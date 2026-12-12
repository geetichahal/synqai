/**
 * The password lock's cryptography, with no browser storage in it (so it can be tested).
 *
 * One random 256-bit data key encrypts everything (AES-GCM). That key is kept
 * only in "wrapped" (encrypted) form, twice:
 *   - with a key stretched from the password (PBKDF2, 600,000 rounds of SHA-256), and
 *   - with a key stretched from the recovery code (a random 100-bit code).
 * Either one unlocks the data key, so a forgotten password can be replaced with
 * the recovery code, and changing the password only re-wraps the data key.
 *
 * Each saved value is encrypted on its own with a fresh random IV, and tied to
 * its storage name so an encrypted chat can't be swapped in where the keys belong.
 * A known sentence encrypted with the data key ("check") confirms the right key.
 *
 * Version 1 vaults (before recovery codes) used the password-stretched key
 * directly as the data key. Its raw bytes are what PBKDF2 derives, so upgrading
 * just wraps those same bytes: no data has to be re-encrypted.
 */

export const VAULT_META_KEY = "synqai:vault";
export const VAULT_SKIP_KEY = "synqai:vault-skip";
export const PBKDF2_ITERATIONS = 600_000;
/** The recovery code is random (100 bits), so it needs far less stretching than a password. */
export const RECOVERY_ITERATIONS = 100_000;
export const MIN_PASSWORD_LENGTH = 8;

const CHECK_LABEL = "synqai:vault-check";
const CHECK_TEXT = "SynqAI vault: password ok";
const PW_LABEL = "synqai:vault-key:password";
const RC_LABEL = "synqai:vault-key:recovery";
const FORMAT = "v1.";

/** A data key wrapped by a secret: the salt and rounds to stretch the secret, and the wrapped key. */
export interface Wrap {
  salt: string;
  iterations: number;
  key: string;
}

export interface VaultMetaV1 {
  v: 1;
  /** Optional first name for "Welcome back". Not secret, so not encrypted. */
  name?: string;
  salt: string;
  iterations: number;
  check: string;
  createdAt: number;
}

export interface VaultMetaV2 {
  v: 2;
  name?: string;
  password: Wrap;
  recovery: Wrap;
  check: string;
  createdAt: number;
}

export type VaultMeta = VaultMetaV1 | VaultMetaV2;

/** An unlocked vault: the usable key, and its raw bytes for re-wrapping (kept only briefly). */
export interface Opened {
  key: CryptoKey;
  raw: Uint8Array<ArrayBuffer>;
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

async function stretch(secret: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<Uint8Array<ArrayBuffer>> {
  const base = await crypto.subtle.importKey("raw", enc.encode(secret), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, base, 256));
}

/** A usable AES-GCM key that can't be exported again. */
export function importKey(raw: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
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

async function wrap(secret: string, raw: Uint8Array<ArrayBuffer>, iterations: number, label: string): Promise<Wrap> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const kek = await importKey(await stretch(secret, salt, iterations));
  return { salt: toBase64(salt), iterations, key: await encryptText(kek, toBase64(raw), label) };
}

async function unwrap(secret: string, w: Wrap, label: string): Promise<Uint8Array<ArrayBuffer> | null> {
  try {
    const kek = await importKey(await stretch(secret, fromBase64(w.salt), w.iterations));
    return fromBase64(await decryptText(kek, w.key, label));
  } catch {
    return null;
  }
}

// ---------- Recovery codes ----------

// Crockford base32: no I, L, O or U, so the code is easy to read back.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** 20 random characters (100 bits) in five groups: "K7QF-2M9X-…". */
export function makeRecoveryCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  const chars = [...bytes].map((b) => ALPHABET[b & 31]).join("");
  return chars.match(/.{4}/g)!.join("-");
}

/** Accepts the code however it was typed back; null if it can't be a code. */
export function normalizeRecoveryCode(input: string): string | null {
  const s = input
    .toUpperCase()
    .replace(/[\s-]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
  if (s.length !== 20 || [...s].some((c) => !ALPHABET.includes(c))) return null;
  return s.match(/.{4}/g)!.join("-");
}

// ---------- Vaults ----------

export async function createVault(
  password: string,
  name?: string,
  iterations = PBKDF2_ITERATIONS,
  now = Date.now(),
): Promise<{ meta: VaultMetaV2; key: CryptoKey; recoveryCode: string }> {
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const key = await importKey(raw);
  const recoveryCode = makeRecoveryCode();
  const meta: VaultMetaV2 = {
    v: 2,
    password: await wrap(password, raw, iterations, PW_LABEL),
    recovery: await wrap(recoveryCode, raw, Math.min(iterations, RECOVERY_ITERATIONS), RC_LABEL),
    check: await encryptText(key, CHECK_TEXT, CHECK_LABEL),
    createdAt: now,
  };
  const cleanName = name?.trim().slice(0, 40);
  if (cleanName) meta.name = cleanName;
  return { meta, key, recoveryCode };
}

/** Unlocks with the password (either version), or null if it's wrong. */
export async function openWithPassword(meta: VaultMeta, password: string): Promise<Opened | null> {
  const raw = meta.v === 1 ? await stretch(password, fromBase64(meta.salt), meta.iterations) : await unwrap(password, meta.password, PW_LABEL);
  return raw ? confirm(meta, raw) : null;
}

/** Unlocks with the recovery code, or null if it's wrong (version 1 vaults have none). */
export async function openWithRecovery(meta: VaultMeta, code: string): Promise<Opened | null> {
  const clean = normalizeRecoveryCode(code);
  if (meta.v !== 2 || !clean) return null;
  const raw = await unwrap(clean, meta.recovery, RC_LABEL);
  return raw ? confirm(meta, raw) : null;
}

async function confirm(meta: VaultMeta, raw: Uint8Array<ArrayBuffer>): Promise<Opened | null> {
  if (raw.length !== 32) return null;
  const key = await importKey(raw);
  return (await keyFits(meta, key)) ? { key, raw } : null;
}

/** Whether a key (say, one remembered from earlier) still matches the vault. */
export async function keyFits(meta: VaultMeta, key: CryptoKey): Promise<boolean> {
  try {
    return (await decryptText(key, meta.check, CHECK_LABEL)) === CHECK_TEXT;
  } catch {
    return false;
  }
}

/** A new password for the same data key (and, for a version 1 vault, its first recovery code). */
export async function setPassword(
  meta: VaultMeta,
  opened: Opened,
  password: string,
  iterations = PBKDF2_ITERATIONS,
): Promise<{ meta: VaultMetaV2; recoveryCode?: string }> {
  const pw = await wrap(password, opened.raw, iterations, PW_LABEL);
  if (meta.v === 2) return { meta: { ...meta, password: pw } };
  const recoveryCode = makeRecoveryCode();
  return { meta: upgraded(meta, pw, await wrap(recoveryCode, opened.raw, Math.min(iterations, RECOVERY_ITERATIONS), RC_LABEL)), recoveryCode };
}

/** A fresh recovery code; the old one stops working. Upgrades a version 1 vault (it needs the password then). */
export async function setRecoveryCode(
  meta: VaultMeta,
  opened: Opened,
  password?: string,
  iterations = PBKDF2_ITERATIONS,
): Promise<{ meta: VaultMetaV2; recoveryCode: string }> {
  const recoveryCode = makeRecoveryCode();
  const rc = await wrap(recoveryCode, opened.raw, Math.min(iterations, RECOVERY_ITERATIONS), RC_LABEL);
  if (meta.v === 2) return { meta: { ...meta, recovery: rc }, recoveryCode };
  if (!password) throw new Error("A version 1 vault needs the password to upgrade.");
  return { meta: upgraded(meta, await wrap(password, opened.raw, iterations, PW_LABEL), rc), recoveryCode };
}

function upgraded(meta: VaultMetaV1, password: Wrap, recovery: Wrap): VaultMetaV2 {
  const next: VaultMetaV2 = { v: 2, password, recovery, check: meta.check, createdAt: meta.createdAt };
  if (meta.name) next.name = meta.name;
  return next;
}

const isWrap = (w: unknown): w is Wrap =>
  !!w && typeof (w as Wrap).salt === "string" && typeof (w as Wrap).key === "string" && (w as Wrap).iterations > 0;

export function parseMeta(raw: string | null): VaultMeta | null {
  if (!raw) return null;
  try {
    const m = JSON.parse(raw) as VaultMeta;
    if (!m || typeof m.check !== "string") return null;
    if (m.v === 1) return typeof m.salt === "string" && m.iterations > 0 ? m : null;
    if (m.v === 2) return isWrap(m.password) && isWrap(m.recovery) ? m : null;
    return null;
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
