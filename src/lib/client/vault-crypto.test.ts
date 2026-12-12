import { describe, expect, it } from "vitest";
import {
  createVault,
  decryptText,
  encryptText,
  fromBase64,
  keyFits,
  openVault,
  parseMeta,
  passwordProblem,
  passwordStrength,
  toBase64,
} from "./vault-crypto";

// Fewer rounds keep the tests fast; the app uses PBKDF2_ITERATIONS.
const FAST = 1000;

describe("vault crypto", () => {
  it("opens with the right password and not with a wrong one", async () => {
    const { meta } = await createVault("correct horse 42", "Asha", FAST);
    expect(await openVault(meta, "correct horse 42")).not.toBeNull();
    expect(await openVault(meta, "correct horse 43")).toBeNull();
    expect(await openVault(meta, "")).toBeNull();
  });

  it("never stores the password", async () => {
    const { meta } = await createVault("my-secret-pass", undefined, FAST);
    expect(JSON.stringify(meta)).not.toContain("my-secret-pass");
    expect(meta.name).toBeUndefined();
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
    expect(await keyFits(a.meta, b.key)).toBe(false); // same password, different salt
  });

  it("parses only valid metadata", async () => {
    const { meta } = await createVault("password123", "  Ravi  ", FAST);
    expect(meta.name).toBe("Ravi");
    expect(parseMeta(JSON.stringify(meta))).toEqual(meta);
    expect(parseMeta(null)).toBeNull();
    expect(parseMeta("{")).toBeNull();
    expect(parseMeta(JSON.stringify({ v: 2 }))).toBeNull();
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
