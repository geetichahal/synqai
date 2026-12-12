/**
 * Tiny localStorage-backed stores, read with React's useSyncExternalStore.
 *
 * Everything personal (keys, chats, quota, spend) is kept in the browser.
 * The server renders with the defaults, and the browser fills in saved data
 * after hydration, so server and client HTML always match.
 */
import { useSyncExternalStore } from "react";
import type { KeyCheck } from "../providers/key-check";
import type { LimitOverrides } from "../providers/overrides";
import type { ProviderId } from "../providers/types";
import { EMPTY_MEMORY, type MemoryState, type MemoryUse } from "../memory/memory";
import type { ActivityEntry } from "../quota/dashboard";
import type { RunRecord } from "../leaderboard/leaderboard";
import type { FileText } from "../files/files";
import type { AlertsSeen } from "../router/budget";
import type { TrackerState } from "../quota/tracker";
import type { SpendState } from "../router/cost";
import type { ModelRef, PaidSettings, RouteMode } from "../router/router";
import { VAULT_META_KEY } from "./vault-crypto";

export interface LocalStore<T> {
  get(): T;
  set(value: T | ((prev: T) => T)): void;
  subscribe(listener: () => void): () => void;
  getServerSnapshot(): T;
}

/** Fired when the browser's storage is full and a change couldn't be saved. */
export const STORAGE_FULL_EVENT = "synqai:storage-full";

/**
 * Where stores read and write. Without a password: the browser's local storage.
 * With the password lock on: an in-memory copy, filled when the student logs in;
 * every change is handed to the lock (lib/client/vault.ts), which encrypts it
 * before it's saved. While locked the copy is empty, so pages see no data.
 */
export interface StorageBackend {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const plainBackend: StorageBackend = {
  getItem: (k) => localStorage.getItem(k),
  setItem: (k, v) => localStorage.setItem(k, v),
  removeItem: (k) => localStorage.removeItem(k),
};

const decrypted = new Map<string, string>();
let persist: ((key: string, value: string | null) => void) | null = null;

const memoryBackend: StorageBackend = {
  getItem: (k) => decrypted.get(k) ?? null,
  setItem: (k, v) => {
    decrypted.set(k, v);
    persist?.(k, v);
  },
  removeItem: (k) => {
    decrypted.delete(k);
    persist?.(k, null);
  },
};

let backend: StorageBackend | null = null;

function currentBackend(): StorageBackend {
  // Decided on first use, before the lock's code has loaded: with a password, never read plain storage.
  backend ??= localStorage.getItem(VAULT_META_KEY) ? memoryBackend : plainBackend;
  return backend;
}

/** For the password lock only. */
export const lockStorage = {
  /** The decrypted copy of every store, by storage name. */
  memory: decrypted,
  /** Switch between plain storage and the encrypted copy, then refresh every store. */
  useEncrypted(on: boolean, save: ((key: string, value: string | null) => void) | null) {
    backend = on ? memoryBackend : plainBackend;
    persist = on ? save : null;
    refreshAllStores();
  },
};

/** Storage names of every store, for encrypting existing data at sign-up. */
export const STORE_KEYS: string[] = [];
const refreshers = new Set<() => void>();

/** Tells every store to read again (after logging in, locking or loading another tab's change). */
export function refreshAllStores(): void {
  refreshers.forEach((r) => r());
}

export function createLocalStore<T>(key: string, fallback: T): LocalStore<T> {
  const listeners = new Set<() => void>();
  let cachedRaw: string | null | undefined;
  let cachedValue: T = fallback;
  // If the browser's storage is full, the latest value is kept here for this visit.
  let unsaved: string | null = null;
  STORE_KEYS.push(key);
  refreshers.add(() => {
    unsaved = null;
    listeners.forEach((l) => l());
  });

  // Must return the same object until the stored text changes (useSyncExternalStore rule).
  function get(): T {
    const raw = unsaved ?? currentBackend().getItem(key);
    if (raw !== cachedRaw) {
      cachedRaw = raw;
      try {
        cachedValue = raw === null ? fallback : (JSON.parse(raw) as T);
      } catch {
        cachedValue = fallback;
      }
    }
    return cachedValue;
  }

  return {
    get,
    set(value) {
      const next = typeof value === "function" ? (value as (prev: T) => T)(get()) : value;
      const json = JSON.stringify(next);
      try {
        currentBackend().setItem(key, json);
        unsaved = null;
      } catch {
        // Storage full (big files in a long chat): keep working, but it won't survive a reload.
        unsaved = json;
        window.dispatchEvent(new Event(STORAGE_FULL_EVENT));
      }
      listeners.forEach((l) => l());
    },
    subscribe(listener) {
      listeners.add(listener);
      // Keep other open tabs in sync (the lock does this itself for encrypted data).
      const onStorage = (e: StorageEvent) => {
        if (e.key === key) listener();
      };
      window.addEventListener("storage", onStorage);
      return () => {
        listeners.delete(listener);
        window.removeEventListener("storage", onStorage);
      };
    },
    getServerSnapshot: () => fallback,
  };
}

export function useStore<T>(store: LocalStore<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.getServerSnapshot);
}

// ---------- The app's stores ----------

export type Keys = Partial<Record<ProviderId, string>>;

export interface Settings {
  mode: RouteMode;
  paid: PaidSettings;
  disabled: string[];
  order?: ModelRef[];
  /** Compare mode: send each question to 2–3 free models at once. */
  compare?: { on: boolean; models: ModelRef[] };
}

export interface ReplyMeta {
  provider?: ProviderId;
  model?: string;
  lane?: "free" | "paid";
  /** "Gemini: rate limit reached", one per model that failed before this one answered. */
  switches: { provider: ProviderId; model: string; reason: string }[];
  droppedMessages?: number;
  usage?: { inputTokens: number; outputTokens: number };
  usageEstimated?: boolean;
  costUsd?: number;
  status: "streaming" | "done" | "stopped" | "error";
  /** What memory the model was given: saved notes and how many earlier messages were summarised. */
  memory?: MemoryUse;
  /** True while older messages are being summarised, before the question is sent. */
  remembering?: boolean;
  error?: string;
  retryAt?: number;
  /** The student's 👍 / 👎 on this answer. */
  rating?: 1 | -1;
}

/** One model's answer in a compare reply. */
export interface CompareAnswer extends ModelRef {
  content: string;
  status: "streaming" | "done" | "error" | "stopped";
  error?: string;
  retryAt?: number;
  usage?: { inputTokens: number; outputTokens: number };
  usageEstimated?: boolean;
  /** How long the full answer took. */
  ms?: number;
  rating?: 1 | -1;
}

export interface UiMessage {
  id: string;
  role: "user" | "assistant";
  /** For a compare reply: the chosen answer, which is what later questions see. */
  content: string;
  createdAt: number;
  meta?: ReplyMeta;
  compare?: CompareAnswer[];
  /** Which compare answer the conversation continues with. */
  chosen?: number;
  /** Files attached to a question: their text, read in the browser. */
  files?: FileText[];
}

export const DEFAULT_SETTINGS: Settings = {
  mode: { type: "auto" },
  paid: { enabled: false, monthlyCapUsd: 2, approval: "ask" },
  disabled: [],
};

const EMPTY_KEYS: Keys = {};
const EMPTY_CHAT: UiMessage[] = [];
const EMPTY_ACTIVITY: ActivityEntry[] = [];

export const keysStore = createLocalStore<Keys>("synqai:keys", EMPTY_KEYS);
export const settingsStore = createLocalStore<Settings>("synqai:settings", DEFAULT_SETTINGS);
export const chatStore = createLocalStore<UiMessage[]>("synqai:chat", EMPTY_CHAT);
export const quotaStore = createLocalStore<TrackerState | null>("synqai:quota", null);
export const spendStore = createLocalStore<SpendState | null>("synqai:spend", null);
/** Result of the last "Test key" per provider, including its live model list. */
export const checksStore = createLocalStore<Partial<Record<ProviderId, KeyCheck>>>("synqai:checks", {});
/** The student's own free-tier limits, on top of the catalog's estimates. */
export const limitsStore = createLocalStore<LimitOverrides>("synqai:limits", {});
/** Recent answers and switches, for the dashboard. */
export const activityStore = createLocalStore<ActivityEntry[]>("synqai:activity", EMPTY_ACTIVITY);
/** Notes about the student and the summary of this chat (see lib/memory). */
export const memoryStore = createLocalStore<MemoryState>("synqai:memory", EMPTY_MEMORY);
/** Budget alerts the student closed this month (each shows once). */
export const budgetAlertsStore = createLocalStore<AlertsSeen | null>("synqai:budget-alerts", null);
/** One record per answer, for the model leaderboard (see lib/leaderboard). */
export const runsStore = createLocalStore<RunRecord[]>("synqai:runs", []);
