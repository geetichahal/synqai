/**
 * Tiny stores for the student's data, read with React's useSyncExternalStore.
 *
 * Everything personal (keys, chats, quota, spend) belongs to the signed-in
 * account and is saved on the server. The server renders with the defaults,
 * and the browser fills in the data after hydration, so the HTML always matches.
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

export interface LocalStore<T> {
  get(): T;
  set(value: T | ((prev: T) => T)): void;
  subscribe(listener: () => void): () => void;
  getServerSnapshot(): T;
}

/** Fired when a change is too big to save to the account (a very long chat with big files). */
export const STORAGE_FULL_EVENT = "synqai:storage-full";

/**
 * Where stores read and write: an in-memory copy of the signed-in student's
 * data, filled from their account when the app opens (lib/client/account.ts).
 * Every change is handed to the account layer, which saves it to the server.
 * Signed out, the copy is empty, so pages see no data.
 */
export interface StorageBackend {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const loaded = new Map<string, string>();
const refreshers = new Set<() => void>();
let persist: ((key: string, value: string | null) => void) | null = null;

const memoryBackend: StorageBackend = {
  getItem: (k) => loaded.get(k) ?? null,
  setItem: (k, v) => {
    loaded.set(k, v);
    persist?.(k, v);
  },
  removeItem: (k) => {
    loaded.delete(k);
    persist?.(k, null);
  },
};

const currentBackend = () => memoryBackend;

/** For the account layer only. */
export const accountStorage = {
  /** The loaded copy of every store, by storage name ("synqai:chat"…). */
  memory: loaded,
  /** Where changes go (null: nowhere, e.g. signed out). Refreshes every store. */
  connect(save: ((key: string, value: string | null) => void) | null) {
    persist = save;
    refreshAllStores();
  },
};

/** Reads one item of the loaded copy, by storage name. For lib/client/chats.ts, whose names are per conversation. */
export function readItem(key: string): string | null {
  return memoryBackend.getItem(key);
}

/** Writes (or with null, removes) one item, and saves the change to the account. */
export function writeItem(key: string, value: string | null): void {
  if (value === null) memoryBackend.removeItem(key);
  else memoryBackend.setItem(key, value);
}

/** Runs `fn` whenever every store is told to read again (log-in, another tab's change, a chat loaded). */
export function onStoresRefresh(fn: () => void): () => void {
  refreshers.add(fn);
  return () => refreshers.delete(fn);
}

/** Storage names of every store ("synqai:chat"…), for importing data saved in this browser before accounts. */
export const STORE_KEYS: string[] = [];

/** Tells every store to read again (after logging in, locking or loading another tab's change). */
export function refreshAllStores(): void {
  refreshers.forEach((r) => r());
}

export function createLocalStore<T>(key: string, fallback: T): LocalStore<T> {
  const listeners = new Set<() => void>();
  let cachedRaw: string | null | undefined;
  let cachedValue: T = fallback;
  STORE_KEYS.push(key);
  refreshers.add(() => listeners.forEach((l) => l()));

  // Must return the same object until the stored text changes (useSyncExternalStore rule).
  function get(): T {
    const raw = currentBackend().getItem(key);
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
      currentBackend().setItem(key, json);
      listeners.forEach((l) => l());
    },
    subscribe(listener) {
      listeners.add(listener);
      // Other tabs' changes arrive through the account layer, which refreshes every store.
      return () => {
        listeners.delete(listener);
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
const EMPTY_ACTIVITY: ActivityEntry[] = [];

export const keysStore = createLocalStore<Keys>("synqai:keys", EMPTY_KEYS);
export const settingsStore = createLocalStore<Settings>("synqai:settings", DEFAULT_SETTINGS);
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
