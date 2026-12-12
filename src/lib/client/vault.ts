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
  openVault,
  parseMeta,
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
  setState({ status: "open", name: meta.name, stay });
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
  setState({ status: "locked", name: meta.name });
}

function onStorage(e: StorageEvent) {
  if (e.key === VAULT_META_KEY || e.key === LOCK_SIGNAL_KEY || (e.key === null && state.status === "open")) {
    // Locked, password changed, or everything erased in another tab: save what's
    // waiting (unless the password changed, when the old key no longer fits), then start again.
    const before = e.key === LOCK_SIGNAL_KEY ? flush() : Promise.resolve(pending.clear());
    void before.then(async () => {
      key = null;
      lockStorage.memory.clear();
      await start();
      refreshAllStores();
    });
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

export async function signUp(password: string, name: string | undefined, remember: boolean): Promise<void> {
  if (readMeta()) throw new Error("This device already has an account. Log in instead.");
  const { meta, key: k } = await createVault(password, name);
  // Encrypt what's already here (a student who used SynqAI before signing up keeps everything).
  const existing = new Map<string, string>();
  for (const n of STORE_KEYS) {
    const v = localStorage.getItem(n);
    if (v !== null) existing.set(n, v);
  }
  for (const [n, v] of existing) localStorage.setItem(encName(n), await encryptText(k, v, n));
  localStorage.setItem(VAULT_META_KEY, JSON.stringify(meta));
  for (const n of existing.keys()) localStorage.removeItem(n);
  localStorage.removeItem(VAULT_SKIP_KEY);
  lockStorage.memory.clear();
  existing.forEach((v, n) => lockStorage.memory.set(n, v));
  await rememberKey(k, remember);
  openWith(k, meta, remember ? "remember" : "session");
}

/** False if the password is wrong. */
export async function logIn(password: string, remember: boolean): Promise<boolean> {
  const meta = readMeta();
  if (!meta) throw new Error("There's no account on this device yet.");
  const k = await openVault(meta, password);
  if (!k) return false;
  await loadAll(k);
  await rememberKey(k, remember);
  openWith(k, meta, remember ? "remember" : "session");
  return true;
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
  setState({ status: "locked", name: readMeta()?.name });
}

/** False if the current password is wrong. Other open tabs move to the new password. */
export async function changePassword(current: string, next: string): Promise<boolean> {
  const meta = readMeta();
  const old = key;
  if (!meta || !old) return false;
  if (!(await openVault(meta, current))) return false;
  await flush();
  key = null; // changes made meanwhile wait, then are saved with the new key
  try {
    const { meta: fresh, key: k } = await createVault(next, meta.name);
    fresh.createdAt = meta.createdAt;
    const sealed: [string, string][] = [];
    for (const [n, v] of lockStorage.memory) sealed.push([encName(n), await encryptText(k, v, n)]);
    await rememberKey(k, state.stay === "remember"); // before the new meta, so other tabs find this key
    for (const [n, v] of sealed) localStorage.setItem(n, v);
    localStorage.setItem(VAULT_META_KEY, JSON.stringify(fresh));
    key = k;
    void flush();
    return true;
  } catch (err) {
    key = old;
    throw err;
  }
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
