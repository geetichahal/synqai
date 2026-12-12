import { describe, expect, it } from "vitest";
import {
  createVault,
  decryptText,
  encryptText,
  fromBase64,
  keyFits,
  makeRecoveryCode,
  normalizeRecoveryCode,
  openWithPassword,
  openWithRecovery,
  parseMeta,
  passwordProblem,
  passwordStrength,
  setPassword,
  setRecoveryCode,
  toBase64,
  type VaultMetaV1,
} from "./vault-crypto";

// Fewer rounds keep the tests fast; the app uses PBKDF2_ITERATIONS.
const FAST = 1000;

/** A vault made the way version 1 did (the live site until recovery codes): the password key is the data key. */
async function makeV1(password: string, name?: string): Promise<{ meta: VaultMetaV1; key: CryptoKey }> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: FAST },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  const meta: VaultMetaV1 = {
    v: 1,
    salt: toBase64(salt),
    iterations: FAST,
    check: await encryptText(key, "SynqAI vault: password ok", "synqai:vault-check"),
    createdAt: 1,
  };
  if (name) meta.name = name;
  return { meta, key };
}

describe("vault crypto", () => {
  it("opens with the right password and not with a wrong one", async () => {
    const { meta } = await createVault("correct horse 42", "Asha", FAST);
    expect(await openWithPassword(meta, "correct horse 42")).not.toBeNull();
    expect(await openWithPassword(meta, "correct horse 43")).toBeNull();
    expect(await openWithPassword(meta, "")).toBeNull();
  });

  it("opens with the recovery code, however it's typed", async () => {
    const { meta, recoveryCode, key } = await createVault("password123", undefined, FAST);
    const sealed = await encryptText(key, "my chats", "synqai:chat");
    const typed = recoveryCode.toLowerCase().replace(/-/g, " ").replace(/0/g, "o");
    const opened = await openWithRecovery(meta, typed);
    expect(opened).not.toBeNull();
    expect(await decryptText(opened!.key, sealed, "synqai:chat")).toBe("my chats");
    expect(await openWithRecovery(meta, makeRecoveryCode())).toBeNull();
    expect(await openWithRecovery(meta, "not a code")).toBeNull();
  });

  it("never stores the password or the recovery code", async () => {
    const { meta, recoveryCode } = await createVault("my-secret-pass", undefined, FAST);
    const json = JSON.stringify(meta);
    expect(json).not.toContain("my-secret-pass");
    expect(json).not.toContain(recoveryCode);
    expect(json).not.toContain(recoveryCode.replace(/-/g, ""));
    expect(meta.name).toBeUndefined();
  });

  it("forgot password: the recovery code sets a new password and keeps the data", async () => {
    const { meta, key } = await createVault("old-password", undefined, FAST);
    const { recoveryCode } = await createVault("x".repeat(8), undefined, FAST); // a different code: must fail
    expect(await openWithRecovery(meta, recoveryCode)).toBeNull();

    const v = await createVault("old-password", undefined, FAST);
    const sealed = await encryptText(v.key, "notes", "k");
    const opened = (await openWithRecovery(v.meta, v.recoveryCode))!;
    const { meta: next, recoveryCode: none } = await setPassword(v.meta, opened, "brand-new-pass", FAST);
    expect(none).toBeUndefined(); // already had a code; it stays the same
    expect(await openWithPassword(next, "old-password")).toBeNull();
    const again = (await openWithPassword(next, "brand-new-pass"))!;
    expect(await decryptText(again.key, sealed, "k")).toBe("notes");
    expect(await openWithRecovery(next, v.recoveryCode)).not.toBeNull();
    expect(key).toBeDefined();
  });

  it("a new recovery code replaces the old one", async () => {
    const v = await createVault("password123", undefined, FAST);
    const opened = (await openWithPassword(v.meta, "password123"))!;
    const { meta, recoveryCode } = await setRecoveryCode(v.meta, opened, undefined, FAST);
    expect(recoveryCode).not.toBe(v.recoveryCode);
    expect(await openWithRecovery(meta, v.recoveryCode)).toBeNull();
    expect(await openWithRecovery(meta, recoveryCode)).not.toBeNull();
    expect(await openWithPassword(meta, "password123")).not.toBeNull();
  });

  it("upgrades a version 1 vault without re-encrypting its data", async () => {
    const { meta: v1, key: oldKey } = await makeV1("Study-hard-2026!", "Asha");
    const sealed = await encryptText(oldKey, "gsk_secret", "synqai:keys");
    const opened = (await openWithPassword(v1, "Study-hard-2026!"))!;
    expect(opened).not.toBeNull();
    expect(await openWithPassword(v1, "wrong-password")).toBeNull();
    expect(await openWithRecovery(v1, makeRecoveryCode())).toBeNull(); // v1 has no code

    const { meta: v2, recoveryCode } = await setRecoveryCode(v1, opened, "Study-hard-2026!", FAST);
    expect(v2.v).toBe(2);
    expect(v2.name).toBe("Asha");
    const byPassword = (await openWithPassword(v2, "Study-hard-2026!"))!;
    const byCode = (await openWithRecovery(v2, recoveryCode))!;
    expect(await decryptText(byPassword.key, sealed, "synqai:keys")).toBe("gsk_secret");
    expect(await decryptText(byCode.key, sealed, "synqai:keys")).toBe("gsk_secret");
    expect(await keyFits(v2, oldKey)).toBe(true); // a remembered session stays valid
  });

  it("changing a version 1 password also creates its first recovery code", async () => {
    const { meta: v1 } = await makeV1("first-password");
    const opened = (await openWithPassword(v1, "first-password"))!;
    const { meta, recoveryCode } = await setPassword(v1, opened, "second-password", FAST);
    expect(recoveryCode).toBeDefined();
    expect(await openWithPassword(meta, "first-password")).toBeNull();
    expect(await openWithPassword(meta, "second-password")).not.toBeNull();
    expect(await openWithRecovery(meta, recoveryCode!)).not.toBeNull();
  });

  it("round-trips text, including emoji and Hindi", async () => {
    const { key } = await createVault("password123", undefined, FAST);
    const text = JSON.stringify({ chat: "नमस्ते 👋 sk-abc" });
    const sealed = await encryptText(key, text, "synqai:chat");
    expect(sealed).not.toContain("नमस्ते");
    expect(await decryptText(key, sealed, "synqai:chat")).toBe(text);
  });

  it("uses a fresh IV each time", async () => {
    const { key } = await createVault("password123", undefined, FAST);
    expect(await encryptText(key, "same", "k")).not.toBe(await encryptText(key, "same", "k"));
  });

  it("refuses a value moved to another storage name", async () => {
    const { key } = await createVault("password123", undefined, FAST);
    const sealed = await encryptText(key, "{}", "synqai:chat");
    await expect(decryptText(key, sealed, "synqai:keys")).rejects.toThrow();
  });

  it("refuses changed text", async () => {
    const { key } = await createVault("password123", undefined, FAST);
    const sealed = await encryptText(key, "hello world", "k");
    const bytes = fromBase64(sealed.slice(3));
    bytes[bytes.length - 1] ^= 1;
    await expect(decryptText(key, "v1." + toBase64(bytes), "k")).rejects.toThrow();
  });

  it("a key from another vault doesn't fit", async () => {
    const a = await createVault("password-one", undefined, FAST);
    const b = await createVault("password-one", undefined, FAST);
    expect(await keyFits(a.meta, a.key)).toBe(true);
    expect(await keyFits(a.meta, b.key)).toBe(false);
  });

  it("makes readable recovery codes", () => {
    const code = makeRecoveryCode();
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){4}$/);
    expect(makeRecoveryCode()).not.toBe(code);
    expect(normalizeRecoveryCode(" " + code.toLowerCase().replace(/-/g, "") + " ")).toBe(code);
    expect(normalizeRecoveryCode("ABCD-EFGH")).toBeNull();
    expect(normalizeRecoveryCode("UUUU-UUUU-UUUU-UUUU-UUUU")).toBeNull(); // U isn't used
  });

  it("parses only valid metadata", async () => {
    const { meta } = await createVault("password123", "  Ravi  ", FAST);
    expect(meta.name).toBe("Ravi");
    expect(parseMeta(JSON.stringify(meta))).toEqual(meta);
    const { meta: v1 } = await makeV1("password123");
    expect(parseMeta(JSON.stringify(v1))).toEqual(v1);
    expect(parseMeta(null)).toBeNull();
    expect(parseMeta("{")).toBeNull();
    expect(parseMeta(JSON.stringify({ v: 3, check: "x" }))).toBeNull();
    expect(parseMeta(JSON.stringify({ ...meta, recovery: {} }))).toBeNull();
  });

  it("checks new passwords", () => {
    expect(passwordProblem("short")).toMatch(/at least 8/);
    expect(passwordProblem(" spaced-out ")).toMatch(/spaces/);
    expect(passwordProblem("longenough", "different")).toMatch(/match/);
    expect(passwordProblem("longenough", "longenough")).toBeNull();
  });

  it("rates password strength roughly", () => {
    expect(passwordStrength("abc")).toBe(0);
    expect(passwordStrength("password1234")).toBe(0);
    expect(passwordStrength("aaaaaaaaaaaa")).toBe(0);
    expect(passwordStrength("studyhard")).toBe(1);
    expect(passwordStrength("Study-hard-2026!")).toBe(3);
  });
});
