"use client";
/**
 * The password lock ("account") for this device. No server is involved.
 *
 * Signed up: every store is saved encrypted under "synqai:enc:<name>", and the
 * plain copies are removed. Logging in derives the key from the password,
 * decrypts everything into memory, and from then on each change is encrypted
 * again before it's written (lib/client/store.ts hands changes here).
 *
 * Staying logged in: the key (which can't be exported) is kept in IndexedDB
 * with an end time: 30 minutes after the last use, sliding, or 7 days if the
 * student ticked "keep me logged in". Locking deletes it.
 */
import { useSyncExternalStore } from "react";
import { THEME_KEY } from "./theme";
import { lockStorage, refreshAllStores, STORAGE_FULL_EVENT, STORE_KEYS } from "./store";
import {
  createVault,
  decryptText,
  encryptText,
  keyFits,
  openWithPassword,
  openWithRecovery,
  parseMeta,
  setPassword,
  setRecoveryCode,
  VAULT_META_KEY,
  VAULT_SKIP_KEY,
  type VaultMeta,
} from "./vault-crypto";

export type VaultStatus = "loading" | "none" | "skipped" | "locked" | "open";

export interface VaultState {
  status: VaultStatus;
  name?: string;
  /** "session": locks after 30 minutes without use. "remember": stays open until a set day. */
  stay?: "session" | "remember";
  /** Whether a recovery code exists (accounts made before recovery codes get one at their next log-in). */
  hasRecovery?: boolean;
}

export const IDLE_LOCK_MS = 30 * 60_000;
export const REMEMBER_MS = 7 * 24 * 60 * 60_000;

const ENC_PREFIX = "synqai:enc:";
const LOCK_SIGNAL_KEY = "synqai:vault-locked";
const encName = (storeKey: string) => ENC_PREFIX + storeKey.replace(/^synqai:/, "");
const storeName = (encKey: string) => "synqai:" + encKey.slice(ENC_PREFIX.length);

let key: CryptoKey | null = null;
let state: VaultState = { status: "loading" };
const listeners = new Set<() => void>();
let started = false;

function setState(next: VaultState) {
  state = next;
  listeners.forEach((l) => l());
}

const readMeta = (): VaultMeta | null => parseMeta(localStorage.getItem(VAULT_META_KEY));

// ---------- Saving changes, encrypted ----------

const pending = new Map<string, string | null>();
let timer: ReturnType<typeof setTimeout> | undefined;
let chain: Promise<void> = Promise.resolve();

function queueWrite(storeKey: string, value: string | null) {
  pending.set(storeKey, value);
  timer ??= setTimeout(() => void flush(), 150);
}

/** Writes every waiting change, in order. */
function flush(): Promise<void> {
  if (timer) clearTimeout(timer);
  timer = undefined;
  chain = chain.then(async () => {
    const k = key;
    if (!k) return; // kept until there's a key again (mid password change)
    const items = [...pending];
    pending.clear();
    for (const [name, value] of items) {
      if (value === null) {
        localStorage.removeItem(encName(name));
        continue;
      }
      const sealed = await encryptText(k, value, name);
      if (key !== k) return; // locked or password changed meanwhile
      try {
        localStorage.setItem(encName(name), sealed);
      } catch {
        window.dispatchEvent(new Event(STORAGE_FULL_EVENT));
      }
    }
  });
  return chain;
}

/** Decrypts every saved store into memory. Unreadable entries are skipped. */
async function loadAll(k: CryptoKey): Promise<void> {
  const loaded = new Map<string, string>();
  for (let i = 0; i < localStorage.length; i++) {
    const name = localStorage.key(i);
    if (!name?.startsWith(ENC_PREFIX)) continue;
    try {
      loaded.set(storeName(name), await decryptText(k, localStorage.getItem(name) ?? "", storeName(name)));
    } catch {
      // Damaged or from an older password: leave it out rather than fail the whole login.
    }
  }
  lockStorage.memory.clear();
  loaded.forEach((v, n) => lockStorage.memory.set(n, v));
}

function openWith(k: CryptoKey, meta: VaultMeta, stay: "session" | "remember") {
  key = k;
  lockStorage.useEncrypted(true, queueWrite);
  setState({ status: "open", name: meta.name, stay, hasRecovery: meta.v === 2 });
}

// ---------- Staying logged in (IndexedDB) ----------

interface Session {
  key: CryptoKey;
  until: number;
  stay: "session" | "remember";
}

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("synqai-lock", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("session");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function sessionOp<T>(fn: (s: IDBObjectStore) => IDBRequest<T>, mode: IDBTransactionMode): Promise<T | undefined> {
  try {
    const d = await db();
    return await new Promise<T>((resolve, reject) => {
      const req = fn(d.transaction("session", mode).objectStore("session"));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }).finally(() => d.close());
  } catch {
    return undefined; // private windows may block IndexedDB: then every reload asks again
  }
}

const saveSession = (s: Session) => sessionOp((st) => st.put(s, "current"), "readwrite");
const loadSession = () => sessionOp<Session | undefined>((st) => st.get("current") as IDBRequest<Session | undefined>, "readonly");
const clearSession = () => sessionOp((st) => st.delete("current"), "readwrite");

// ---------- Locking after 30 minutes without use ----------

let lastActive = 0;
let lastSaved = 0;

function onActivity() {
  if (state.status !== "open" || state.stay !== "session" || !key) return;
  lastActive = Date.now();
  if (lastActive - lastSaved > 60_000) {
    lastSaved = lastActive;
    void saveSession({ key, until: lastActive + IDLE_LOCK_MS, stay: "session" });
  }
}

async function idleCheck() {
  if (state.status !== "open" || state.stay !== "session") return;
  if (Date.now() - lastActive < IDLE_LOCK_MS) return;
  const s = await loadSession(); // another tab may have been in use
  if (s && s.until > Date.now()) return;
  await lock();
}

// ---------- Start-up and other tabs ----------

async function start() {
  const meta = readMeta();
  if (!meta) {
    setState({ status: localStorage.getItem(VAULT_SKIP_KEY) ? "skipped" : "none" });
    return;
  }
  const s = await loadSession();
  if (s && s.until > Date.now() && (await keyFits(meta, s.key))) {
    await loadAll(s.key);
    lastActive = lastSaved = Date.now();
    openWith(s.key, meta, s.stay);
    return;
  }
  if (s) void clearSession();
  lockStorage.useEncrypted(true, null);
  setState({ status: "locked", name: meta.name, hasRecovery: meta.v === 2 });
}

async function restart(before: Promise<void>) {
  await before;
  key = null;
  lockStorage.memory.clear();
  await start();
  refreshAllStores();
}

function onStorage(e: StorageEvent) {
  if (e.key === VAULT_META_KEY && key) {
    // Password or recovery code changed in another tab: the data key is the same, so carry on.
    const k = key;
    const meta = readMeta();
    if (meta) {
      void keyFits(meta, k).then((fits) => {
        if (key !== k) return;
        if (fits) setState({ ...state, name: meta.name, hasRecovery: meta.v === 2 });
        else void restart(Promise.resolve(pending.clear())); // a different vault now: drop the old key's changes
      });
      return;
    }
  }
  if (e.key === VAULT_META_KEY || e.key === LOCK_SIGNAL_KEY || (e.key === null && state.status === "open")) {
    // Locked, signed up or everything erased in another tab: save what's waiting, then start again.
    void restart(e.key === LOCK_SIGNAL_KEY ? flush() : Promise.resolve(pending.clear()));
    return;
  }
  if (key && e.key?.startsWith(ENC_PREFIX)) {
    const k = key;
    const name = storeName(e.key);
    if (e.newValue === null) {
      lockStorage.memory.delete(name);
      refreshAllStores();
      return;
    }
    decryptText(k, e.newValue, name)
      .then((v) => {
        if (key !== k) return;
        lockStorage.memory.set(name, v);
        refreshAllStores();
      })
      .catch(() => undefined);
  }
}

function ensureStarted() {
  if (started || typeof window === "undefined") return;
  started = true;
  window.addEventListener("storage", onStorage);
  window.addEventListener("pagehide", () => void flush());
  for (const ev of ["pointerdown", "keydown", "scroll"]) window.addEventListener(ev, onActivity, { passive: true });
  setInterval(() => void idleCheck(), 30_000);
  void start();
}

// ---------- What the pages call ----------

/** Creates the account. Returns the recovery code, to show once. */
export async function signUp(password: string, name: string | undefined, remember: boolean): Promise<string> {
  if (readMeta()) throw new Error("This device already has an account. Log in instead.");
  const { meta, key: k, recoveryCode } = await createVault(password, name);
  // Encrypt what's already here (a student who used SynqAI before signing up keeps everything).
  const existing = new Map<string, string>();
  for (const n of STORE_KEYS) {
    const v = localStorage.getItem(n);
    if (v !== null) existing.set(n, v);
  }
  for (const [n, v] of existing) localStorage.setItem(encName(n), await encryptText(k, v, n));
  writeMeta(meta);
  for (const n of existing.keys()) localStorage.removeItem(n);
  localStorage.removeItem(VAULT_SKIP_KEY);
  lockStorage.memory.clear();
  existing.forEach((v, n) => lockStorage.memory.set(n, v));
  await rememberKey(k, remember);
  openWith(k, meta, remember ? "remember" : "session");
  return recoveryCode;
}

export interface Unlocked {
  ok: boolean;
  /** Set when the student must save a (new) recovery code before going on. */
  recoveryCode?: string;
}

/** ok: false if the password is wrong. An account from before recovery codes gets one now. */
export async function logIn(password: string, remember: boolean): Promise<Unlocked> {
  let meta = readMeta();
  if (!meta) throw new Error("There's no account on this device yet.");
  const opened = await openWithPassword(meta, password);
  if (!opened) return { ok: false };
  let recoveryCode: string | undefined;
  if (meta.v === 1) {
    // Same data key, now also unlockable by a recovery code: nothing is re-encrypted.
    const up = await setRecoveryCode(meta, opened, password);
    writeMeta(up.meta);
    meta = up.meta;
    recoveryCode = up.recoveryCode;
  }
  await loadAll(opened.key);
  await rememberKey(opened.key, remember);
  openWith(opened.key, meta, remember ? "remember" : "session");
  return { ok: true, recoveryCode };
}

/** Forgot password: the recovery code sets a new one. ok: false if the code is wrong. */
export async function recoverWithCode(code: string, newPassword: string, remember: boolean): Promise<boolean> {
  const meta = readMeta();
  if (!meta) throw new Error("There's no account on this device yet.");
  const opened = await openWithRecovery(meta, code);
  if (!opened) return false;
  const { meta: next } = await setPassword(meta, opened, newPassword);
  writeMeta(next);
  await loadAll(opened.key);
  await rememberKey(opened.key, remember);
  openWith(opened.key, next, remember ? "remember" : "session");
  return true;
}

/** A new recovery code (the old one stops working). Null if the password is wrong. */
export async function newRecoveryCode(password: string): Promise<string | null> {
  const meta = readMeta();
  if (!meta || !key) return null;
  const opened = await openWithPassword(meta, password);
  if (!opened) return null;
  const { meta: next, recoveryCode } = await setRecoveryCode(meta, opened, password);
  writeMeta(next);
  setState({ ...state, hasRecovery: true });
  return recoveryCode;
}

/**
 * ok: false if the current password is wrong. Only the password's wrapping of the
 * data key changes, so nothing is re-encrypted and other tabs stay logged in.
 * An account from before recovery codes also gets its first one.
 */
export async function changePassword(current: string, next: string): Promise<Unlocked> {
  const meta = readMeta();
  if (!meta || !key) return { ok: false };
  const opened = await openWithPassword(meta, current);
  if (!opened) return { ok: false };
  const { meta: updated, recoveryCode } = await setPassword(meta, opened, next);
  writeMeta(updated);
  setState({ ...state, hasRecovery: true });
  return { ok: true, recoveryCode };
}

function writeMeta(meta: VaultMeta) {
  localStorage.setItem(VAULT_META_KEY, JSON.stringify(meta));
}

async function rememberKey(k: CryptoKey, remember: boolean) {
  lastActive = lastSaved = Date.now();
  await saveSession({ key: k, until: lastActive + (remember ? REMEMBER_MS : IDLE_LOCK_MS), stay: remember ? "remember" : "session" });
}

export async function lock(): Promise<void> {
  await flush();
  key = null;
  await clearSession();
  lockStorage.memory.clear();
  lockStorage.useEncrypted(true, null);
  localStorage.setItem(LOCK_SIGNAL_KEY, String(Date.now())); // other tabs lock too
  const meta = readMeta();
  setState({ status: "locked", name: meta?.name, hasRecovery: meta?.v === 2 });
}

/** Deletes the account and every bit of SynqAI data on this device (the theme stays). */
export async function eraseEverything(): Promise<void> {
  pending.clear();
  key = null;
  await clearSession();
  const names: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const n = localStorage.key(i);
    if (n?.startsWith("synqai:") && n !== THEME_KEY) names.push(n);
  }
  names.forEach((n) => localStorage.removeItem(n));
  lockStorage.memory.clear();
  lockStorage.useEncrypted(false, null);
  setState({ status: "none" });
}

/** "Use without a password": remembered, so the sign-up page isn't shown again. */
export function skipPassword(): void {
  localStorage.setItem(VAULT_SKIP_KEY, "1");
  setState({ status: "skipped" });
}

const SERVER_STATE: VaultState = { status: "loading" };

export function useVault(): VaultState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      ensureStarted();
      return () => listeners.delete(l);
    },
    () => state,
    () => SERVER_STATE,
  );
}

/**
 * A full page load, used whenever the app locks or is erased: Next.js keeps
 * pages you've left alive in memory, and those could still hold decrypted chats.
 */
export function reloadTo(path: string): void {
  window.location.replace(path);
}

/** Only a same-site path, so ?next= can't send the student to another website. */
export function safeNext(raw: string | null | undefined, fallback = "/chat"): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return fallback;
  if (raw.startsWith("/login") || raw.startsWith("/signup")) return fallback;
  return raw;
}
