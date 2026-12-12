/**
 * The password lock's cryptography, with no browser storage in it (so it can be tested).
 *
 * The password is stretched into an AES-GCM key with PBKDF2 (600,000 rounds of
 * SHA-256, a random 16-byte salt). The key never leaves memory, can't be
 * exported, and the password itself is never stored. Each saved value is
 * encrypted on its own with a fresh random IV, and tied to its storage name so
 * an encrypted chat can't be swapped in where the keys belong.
 *
 * A known sentence encrypted with the key ("check") tells a right password from
 * a wrong one without decrypting anything else.
 */

export const VAULT_META_KEY = "synqai:vault";
export const VAULT_SKIP_KEY = "synqai:vault-skip";
export const PBKDF2_ITERATIONS = 600_000;
export const MIN_PASSWORD_LENGTH = 8;

const CHECK_LABEL = "synqai:vault-check";
const CHECK_TEXT = "SynqAI vault: password ok";
const FORMAT = "v1.";

export interface VaultMeta {
  v: 1;
  /** Optional first name for "Welcome back". Not secret, so not encrypted. */
  name?: string;
  salt: string;
  iterations: number;
  check: string;
  createdAt: number;
}

const enc = new TextEncoder();
const dec = new TextDecoder();

export function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** Encrypts text for one storage name. Output: "v1." + base64(iv ‖ ciphertext). */
export async function encryptText(key: CryptoKey, text: string, label: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(label) }, key, enc.encode(text)),
  );
  const out = new Uint8Array(iv.length + sealed.length);
  out.set(iv);
  out.set(sealed, iv.length);
  return FORMAT + toBase64(out);
}

/** Throws if the key is wrong, the label differs, or the text was changed. */
export async function decryptText(key: CryptoKey, payload: string, label: string): Promise<string> {
  if (!payload.startsWith(FORMAT)) throw new Error("Unknown format");
  const bytes = fromBase64(payload.slice(FORMAT.length));
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bytes.subarray(0, 12), additionalData: enc.encode(label) },
    key,
    bytes.subarray(12),
  );
  return dec.decode(plain);
}

export async function createVault(
  password: string,
  name?: string,
  iterations = PBKDF2_ITERATIONS,
  now = Date.now(),
): Promise<{ meta: VaultMeta; key: CryptoKey }> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(password, salt, iterations);
  const meta: VaultMeta = {
    v: 1,
    salt: toBase64(salt),
    iterations,
    check: await encryptText(key, CHECK_TEXT, CHECK_LABEL),
    createdAt: now,
  };
  const cleanName = name?.trim().slice(0, 40);
  if (cleanName) meta.name = cleanName;
  return { meta, key };
}

/** The key if the password is right, otherwise null. */
export async function openVault(meta: VaultMeta, password: string): Promise<CryptoKey | null> {
  const key = await deriveKey(password, fromBase64(meta.salt), meta.iterations);
  return (await keyFits(meta, key)) ? key : null;
}

/** Whether a key (say, one remembered from earlier) still matches the vault. */
export async function keyFits(meta: VaultMeta, key: CryptoKey): Promise<boolean> {
  try {
    return (await decryptText(key, meta.check, CHECK_LABEL)) === CHECK_TEXT;
  } catch {
    return false;
  }
}

export function parseMeta(raw: string | null): VaultMeta | null {
  if (!raw) return null;
  try {
    const m = JSON.parse(raw) as VaultMeta;
    return m && m.v === 1 && typeof m.salt === "string" && typeof m.check === "string" && m.iterations > 0 ? m : null;
  } catch {
    return null;
  }
}

/** Why a new password can't be used, or null if it's fine. */
export function passwordProblem(password: string, confirm?: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (password.trim() !== password) return "Remove the spaces at the start or end.";
  if (confirm !== undefined && confirm !== password) return "The two passwords don't match.";
  return null;
}

/** 0 weak, 1 okay, 2 good, 3 strong. A rough guide, not a guarantee. */
export function passwordStrength(password: string): 0 | 1 | 2 | 3 {
  if (password.length < MIN_PASSWORD_LENGTH) return 0;
  const kinds = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((r) => r.test(password)).length;
  const common = /^(password|qwerty|12345|11111|abc123|iloveyou|letmein|admin)/i.test(password);
  if (common || new Set(password).size < 4) return 0;
  let score = 0;
  if (password.length >= 12) score++;
  if (password.length >= 16) score++;
  if (kinds >= 3) score++;
  if (kinds === 4 && password.length >= 10) score++;
  return Math.max(1, Math.min(3, score)) as 1 | 2 | 3;
}
