"use client";
/**
 * The signed-in account in the browser.
 *
 * Opening the app loads the user's data from /api/data into the stores'
 * in-memory copy (lib/client/store.ts). Each change is then saved back to the
 * server: one PUT per kind of data, a moment after the last change, retried
 * if the network drops. Other open tabs hear about changes over a
 * BroadcastChannel, so they stay in step without reloading.
 *
 * Data saved in this browser before accounts existed is moved into the
 * account the first time the user signs in here.
 */
import { createAuthClient } from "better-auth/react";
import { useSyncExternalStore } from "react";
import { isSyncName, MAX_VALUE_BYTES, SYNC_NAMES } from "../sync-names";
import { migrateSingleChat } from "./chats";
import { accountStorage, memoryStore, refreshAllStores, STORAGE_FULL_EVENT } from "./store";

export const authClient = createAuthClient();

export interface AccountUser {
  id: string;
  name: string;
  email: string;
}

export type SaveState = "saved" | "saving" | "offline";

/** Fired when a new conversation can't be saved because the account has the most chats allowed. */
export const CHAT_LIMIT_EVENT = "synqai:chat-limit";

export interface AccountState {
  status: "loading" | "signed-out" | "ready" | "error";
  user?: AccountUser;
  save: SaveState;
}

const PREFIX = "synqai:";
const SAVE_DELAY_MS = 400;
const RETRY_MS = [2_000, 5_000, 15_000, 30_000];

let state: AccountState = { status: "loading", save: "saved" };
const listeners = new Set<() => void>();
let started = false;

function setState(patch: Partial<AccountState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

// ---------- Saving ----------

const pending = new Map<string, string | null>();
let timer: ReturnType<typeof setTimeout> | null = null;
let saving: Promise<void> | null = null;
let failures = 0;
let channel: BroadcastChannel | null = null;

function queue(storeKey: string, value: string | null) {
  const name = storeKey.slice(PREFIX.length);
  if (!isSyncName(name)) return;
  pending.set(name, value);
  channel?.postMessage({ type: "change", key: storeKey, value });
  setState({ save: state.save === "offline" ? "offline" : "saving" });
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void flush(), SAVE_DELAY_MS);
}

async function sendOne(name: string, value: string | null, keepalive = false): Promise<boolean> {
  if (value !== null && new Blob([value]).size > MAX_VALUE_BYTES) {
    window.dispatchEvent(new Event(STORAGE_FULL_EVENT));
    return true; // Can't ever be saved as is; don't retry forever.
  }
  const res = await fetch(`/api/data/${name}`, {
    method: value === null ? "DELETE" : "PUT",
    headers: value === null ? undefined : { "content-type": "application/json" },
    body: value ?? undefined,
    keepalive,
  });
  void res.body?.cancel(); // nothing to read; let the browser close the request
  if (res.status === 401) {
    // Signed out elsewhere (or the session ended): go to log-in.
    setState({ status: "signed-out" });
    return true;
  }
  if (res.status === 413) {
    window.dispatchEvent(new Event(STORAGE_FULL_EVENT));
    return true;
  }
  if (res.status === 409) {
    window.dispatchEvent(new Event(CHAT_LIMIT_EVENT));
    return true;
  }
  return res.ok;
}

/** Saves everything waiting. Resolves when it's on the server (or when retrying is scheduled). */
export function flush(): Promise<void> {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  saving = (saving ?? Promise.resolve()).then(async () => {
    const batch = [...pending];
    pending.clear();
    const failed: [string, string | null][] = [];
    for (const [name, value] of batch) {
      try {
        if (!(await sendOne(name, value))) failed.push([name, value]);
      } catch {
        failed.push([name, value]);
      }
    }
    for (const [name, value] of failed) if (!pending.has(name)) pending.set(name, value);
    if (pending.size === 0) {
      failures = 0;
      setState({ save: "saved" });
    } else if (failed.length) {
      setState({ save: "offline" });
      const wait = RETRY_MS[Math.min(failures++, RETRY_MS.length - 1)];
      timer = setTimeout(() => void flush(), wait);
    }
  });
  return saving;
}

// ---------- Loading ----------

/** Moves data saved in this browser before accounts (plain localStorage) into the account. */
function importLocal(data: Record<string, string>) {
  for (const name of SYNC_NAMES) {
    const key = PREFIX + name;
    let local: string | null = null;
    try {
      local = localStorage.getItem(key);
    } catch {
      return;
    }
    if (local === null) continue;
    if (!(name in data)) {
      accountStorage.memory.set(key, local);
      pending.set(name, local);
    }
    localStorage.removeItem(key);
  }
}

async function load(): Promise<void> {
  let res: Response;
  try {
    res = await fetch("/api/data", { cache: "no-store" });
  } catch {
    setState({ status: "error" });
    return;
  }
  if (!res.ok) {
    void res.body?.cancel();
    setState({ status: "error" });
    return;
  }
  const body = (await res.json()) as { user: AccountUser | null; data?: Record<string, string> };
  if (!body.user || !body.data) {
    accountStorage.memory.clear();
    accountStorage.connect(null);
    setState({ status: "signed-out", user: undefined });
    return;
  }
  accountStorage.memory.clear();
  for (const [name, json] of Object.entries(body.data)) accountStorage.memory.set(PREFIX + name, json);
  importLocal(body.data);
  accountStorage.connect(queue);
  migrateSingleChat(memoryStore);
  setState({ status: "ready", user: body.user });
  rememberEmail(body.user.email);
  if (pending.size) void flush();
}

function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  if ("BroadcastChannel" in window) {
    channel = new BroadcastChannel("synqai-account");
    channel.onmessage = (e: MessageEvent<{ type: string; key?: string; value?: string | null }>) => {
      if (e.data.type === "signed-out") {
        accountStorage.memory.clear();
        accountStorage.connect(null);
        setState({ status: "signed-out", user: undefined });
      } else if (e.data.type === "change" && e.data.key && state.status === "ready") {
        if (e.data.value === null || e.data.value === undefined) accountStorage.memory.delete(e.data.key);
        else accountStorage.memory.set(e.data.key, e.data.value);
        refreshAllStores();
      } else if (e.data.type === "signed-in" && state.status !== "ready") {
        void load();
      }
    };
  }
  // Closing the tab with changes still waiting: send them on the way out.
  window.addEventListener("pagehide", () => {
    for (const [name, value] of pending) void sendOne(name, value, true).catch(() => {});
  });
  window.addEventListener("beforeunload", (e) => {
    if (state.save !== "saved") e.preventDefault();
  });
  window.addEventListener("online", () => {
    if (pending.size) void flush();
  });
  void load();
}

/** Loads the account again (after signing in, or "Try again" after a network error). */
export function reload(): Promise<void> {
  setState({ status: "loading" });
  channel?.postMessage({ type: "signed-in" });
  return load();
}

export async function signOut(): Promise<void> {
  await flush();
  await authClient.signOut();
  accountStorage.memory.clear();
  accountStorage.connect(null);
  channel?.postMessage({ type: "signed-out" });
  setState({ status: "signed-out", user: undefined });
}

// ---------- The last account used on this device ----------

const LAST_EMAIL_KEY = "synqai:last-email";

/** The email last used to log in here, to fill in the log-in form. */
export function lastEmail(): string {
  try {
    return localStorage.getItem(LAST_EMAIL_KEY) ?? "";
  } catch {
    return "";
  }
}

/** Remembers (or with null, forgets) the email last used to log in here. */
export function rememberEmail(email: string | null): void {
  try {
    if (email) localStorage.setItem(LAST_EMAIL_KEY, email);
    else localStorage.removeItem(LAST_EMAIL_KEY);
  } catch {
    // Storage blocked (private mode): the form just starts empty.
  }
}

/** Erases every kind of data in the account (the account itself stays). */
export async function eraseData(): Promise<boolean> {
  await flush();
  const res = await fetch("/api/data", { method: "DELETE" });
  void res.body?.cancel();
  if (!res.ok) return false;
  accountStorage.memory.clear();
  refreshAllStores();
  return true;
}

/** Deletes the account and all its data, after checking the password. */
export async function deleteAccount(password: string): Promise<string | null> {
  await flush();
  const { error } = await authClient.deleteUser({ password });
  if (error) return error.status === 400 || error.status === 401 ? "That password isn't right." : (error.message ?? "Couldn't delete the account.");
  rememberEmail(null);
  accountStorage.memory.clear();
  accountStorage.connect(null);
  channel?.postMessage({ type: "signed-out" });
  setState({ status: "signed-out", user: undefined });
  return null;
}

function subscribe(listener: () => void) {
  start();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const SERVER_STATE: AccountState = { status: "loading", save: "saved" };

export function useAccount(): AccountState {
  return useSyncExternalStore(subscribe, () => state, () => SERVER_STATE);
}

/** A same-site path to go to after signing in (never an outside link or an auth page). */
export function safeNext(raw: string | null | undefined, fallback = "/chat"): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return fallback;
  const path = raw.split(/[?#]/)[0];
  if (["/login", "/signup", "/forgot-password", "/reset-password", "/verify-email"].includes(path)) return fallback;
  return raw;
}
