"use client";
/**
 * Saved conversations (chat history).
 *
 * Each conversation is one row in the account ("chat:<id>": its messages and
 * the memory summary of that chat), and a small list ("chats") holds every
 * conversation's title, dates and pin, plus which one is open. The list loads
 * with the rest of the account; a conversation is fetched only when it's
 * opened, so the app opens just as fast with 5 chats or 500.
 *
 * A conversation gets its row on its first message: "New chat" only clears
 * the screen, so empty chats never pile up in the list.
 */
import { useSyncExternalStore } from "react";
import type { ChatSummary, MemoryState } from "../memory/memory";
import { accountStorage, createLocalStore, onStoresRefresh, readItem, writeItem, type LocalStore, type UiMessage } from "./store";

export interface ChatInfo {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  pinned?: boolean;
  /** Set once the student renames it; the title then stops following the first question. */
  renamed?: boolean;
  /** The first question, shortened, so the list can be searched without opening every chat. */
  preview?: string;
}

export interface ChatIndex {
  list: ChatInfo[];
  /** The open conversation, or null for a new, empty one. */
  current: string | null;
}

export interface ChatDoc {
  messages: UiMessage[];
  /** Summary of this chat's older messages (see lib/memory). */
  summary: ChatSummary | null;
}

export type OpenStatus = "new" | "loading" | "ready" | "error" | "missing";

const EMPTY_INDEX: ChatIndex = { list: [], current: null };
const EMPTY_MESSAGES: UiMessage[] = [];
const TITLE_CHARS = 60;
const PREVIEW_CHARS = 160;

export const chatIndexStore = createLocalStore<ChatIndex>("synqai:chats", EMPTY_INDEX);

const docKey = (id: string) => `synqai:chat:${id}`;
const newChatId = () => crypto.randomUUID();

// ---------- Reading and writing one conversation ----------

const parsed = new Map<string, { raw: string; doc: ChatDoc }>();

/** A loaded conversation, or null if it isn't loaded (or doesn't exist yet). */
export function getDoc(id: string): ChatDoc | null {
  const raw = readItem(docKey(id));
  if (raw === null) return null;
  const hit = parsed.get(id);
  if (hit?.raw === raw) return hit.doc;
  let doc: ChatDoc;
  try {
    const value = JSON.parse(raw) as Partial<ChatDoc>;
    doc = { messages: Array.isArray(value.messages) ? value.messages : [], summary: value.summary ?? null };
  } catch {
    doc = { messages: [], summary: null };
  }
  parsed.set(id, { raw, doc });
  return doc;
}

/** A conversation the list knows about but whose messages haven't been fetched. */
const needsFetch = (id: string) => readItem(docKey(id)) === null && chatIndexStore.get().list.some((c) => c.id === id);

/** A short title from the first question: its first line, without Markdown marks. */
export function titleFrom(text: string, fileName?: string): string {
  const line =
    text
      .split("\n")
      .map((l) => l.replace(/[#>*_`~|]+/g, " ").replace(/\s+/g, " ").trim())
      .find(Boolean) ?? "";
  const title = line || (fileName ? `About ${fileName}` : "New chat");
  return title.length > TITLE_CHARS ? `${title.slice(0, TITLE_CHARS - 1).trimEnd()}…` : title;
}

/**
 * Changes one conversation and keeps its entry in the list up to date (title
 * from the first question, last activity, search preview). Refuses a
 * conversation that is listed but not fetched yet, so a write can never
 * replace a saved chat with only the newest message.
 */
export function updateDoc(id: string, change: (doc: ChatDoc) => ChatDoc): void {
  if (needsFetch(id)) {
    console.warn("[chats] not saved: this chat hasn't finished loading");
    return;
  }
  const before = getDoc(id) ?? { messages: [], summary: null };
  const doc = change(before);
  writeItem(docKey(id), JSON.stringify(doc));

  const first = doc.messages.find((m) => m.role === "user");
  const now = Date.now();
  chatIndexStore.set((index) => {
    const existing = index.list.find((c) => c.id === id);
    const title = existing?.renamed ? existing.title : first ? titleFrom(first.content, first.files?.[0]?.name) : (existing?.title ?? "New chat");
    const preview = first ? first.content.replace(/\s+/g, " ").trim().slice(0, PREVIEW_CHARS) : existing?.preview;
    const changedMessages = doc.messages !== before.messages;
    const entry: ChatInfo = {
      ...(existing ?? { id, createdAt: now }),
      title,
      preview,
      updatedAt: changedMessages || !existing ? now : existing.updatedAt,
    };
    return { ...index, list: existing ? index.list.map((c) => (c.id === id ? entry : c)) : [entry, ...index.list] };
  });
}

/** Messages of one particular conversation, whichever one is open. The chat engine binds to this when a question is sent. */
export function chatMessages(id: string): { get(): UiMessage[]; set(change: (prev: UiMessage[]) => UiMessage[]): void } {
  return {
    get: () => getDoc(id)?.messages ?? EMPTY_MESSAGES,
    set: (change) => updateDoc(id, (doc) => ({ ...doc, messages: change(doc.messages) })),
  };
}

export function getSummary(id: string | null): ChatSummary | null {
  return id ? (getDoc(id)?.summary ?? null) : null;
}

export function setSummary(id: string, change: (prev: ChatSummary | null) => ChatSummary | null): void {
  updateDoc(id, (doc) => ({ ...doc, summary: change(doc.summary) }));
}

/** Memory as the chat engine needs it: the saved notes plus this conversation's summary. */
export function memoryFor(memory: MemoryState, id: string | null): MemoryState {
  return { ...memory, summary: getSummary(id) };
}

// ---------- The open conversation ----------

/** The open conversation's id, creating one (with no row yet) if the screen shows a new chat. */
export function ensureCurrentChat(): string {
  const current = chatIndexStore.get().current;
  if (current) return current;
  const id = newChatId();
  chatIndexStore.set((index) => ({ ...index, current: id }));
  return id;
}

/** The open conversation's messages, as a store the chat screen can read and change. */
export const chatStore: LocalStore<UiMessage[]> = {
  get: () => {
    const id = chatIndexStore.get().current;
    return id ? (getDoc(id)?.messages ?? EMPTY_MESSAGES) : EMPTY_MESSAGES;
  },
  set: (value) => {
    const id = ensureCurrentChat();
    updateDoc(id, (doc) => ({ ...doc, messages: typeof value === "function" ? value(doc.messages) : value }));
  },
  subscribe: (listener) => {
    const a = chatIndexStore.subscribe(listener);
    const b = onStoresRefresh(listener);
    const c = subscribeLoads(listener);
    return () => {
      a();
      b();
      c();
    };
  },
  getServerSnapshot: () => EMPTY_MESSAGES,
};

// ---------- Fetching a conversation when it's opened ----------

const loadState = new Map<string, "loading" | "error" | "missing">();
const loadListeners = new Set<() => void>();

function subscribeLoads(listener: () => void) {
  loadListeners.add(listener);
  return () => loadListeners.delete(listener);
}

function setLoad(id: string, state: "loading" | "error" | "missing" | null) {
  if (state) loadState.set(id, state);
  else loadState.delete(id);
  loadListeners.forEach((l) => l());
}

/** Fetches a listed conversation from the account if it isn't here yet. */
export async function ensureLoaded(id: string): Promise<void> {
  if (!needsFetch(id) || loadState.get(id) === "loading") return;
  setLoad(id, "loading");
  try {
    const res = await fetch(`/api/data/chat:${id}`, { cache: "no-store" });
    if (res.status === 404) {
      void res.body?.cancel();
      setLoad(id, "missing");
      return;
    }
    if (!res.ok) {
      void res.body?.cancel();
      setLoad(id, "error");
      return;
    }
    const { value } = (await res.json()) as { value: string };
    // Straight into the loaded copy: this came from the account, so there's nothing to save back.
    if (readItem(docKey(id)) === null) accountStorage.memory.set(docKey(id), value);
    setLoad(id, null);
  } catch {
    setLoad(id, "error");
  }
}

/** The open conversation and whether its messages are here. */
export function openStatus(index: ChatIndex = chatIndexStore.get()): { id: string | null; status: OpenStatus } {
  const id = index.current;
  if (!id) return { id, status: "new" };
  const listed = index.list.some((c) => c.id === id);
  if (!listed) return { id, status: readItem(docKey(id)) === null ? "new" : "ready" };
  if (readItem(docKey(id)) !== null) return { id, status: "ready" };
  const state = loadState.get(id);
  return { id, status: state === "error" ? "error" : state === "missing" ? "missing" : "loading" };
}

let statusCache: { key: string; value: { id: string | null; status: OpenStatus } } | null = null;
function statusSnapshot() {
  const value = openStatus();
  const key = `${value.id}|${value.status}`;
  if (statusCache?.key !== key) statusCache = { key, value };
  return statusCache.value;
}
const SERVER_STATUS = { id: null, status: "new" as OpenStatus };

/** The open conversation's id and load status, for the chat screen. */
export function useOpenChat(): { id: string | null; status: OpenStatus } {
  return useSyncExternalStore(chatStore.subscribe, statusSnapshot, () => SERVER_STATUS);
}

// ---------- Actions on the list ----------

/** Opens a saved conversation. */
export function openChat(id: string): void {
  chatIndexStore.set((index) => ({ ...index, current: id }));
  void ensureLoaded(id);
}

/** Shows a new, empty chat. Its row is made when the first message is sent. */
export function newChat(): void {
  chatIndexStore.set((index) => ({ ...index, current: null }));
}

export function renameChat(id: string, title: string): void {
  const clean = title.replace(/\s+/g, " ").trim().slice(0, 120);
  if (!clean) return;
  chatIndexStore.set((index) => ({ ...index, list: index.list.map((c) => (c.id === id ? { ...c, title: clean, renamed: true } : c)) }));
}

export function togglePin(id: string): void {
  chatIndexStore.set((index) => ({ ...index, list: index.list.map((c) => (c.id === id ? { ...c, pinned: !c.pinned } : c)) }));
}

export function deleteChat(id: string): void {
  writeItem(docKey(id), null);
  parsed.delete(id);
  chatIndexStore.set((index) => ({ list: index.list.filter((c) => c.id !== id), current: index.current === id ? null : index.current }));
}

export function deleteAllChats(): void {
  for (const c of chatIndexStore.get().list) {
    writeItem(docKey(c.id), null);
    parsed.delete(c.id);
  }
  chatIndexStore.set(EMPTY_INDEX);
}

/** Pinned first, then most recent. */
export function sortChats(list: ChatInfo[]): ChatInfo[] {
  return [...list].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.updatedAt - a.updatedAt);
}

/** Chats whose title or first question contains every word typed. */
export function searchChats(list: ChatInfo[], query: string): ChatInfo[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return list;
  return list.filter((c) => {
    const text = `${c.title} ${c.preview ?? ""}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

/** "Pinned", "Today", "Yesterday", "Previous 7 days", "Previous 30 days", then by month. */
export function groupChats(list: ChatInfo[], now = Date.now()): { label: string; chats: ChatInfo[] }[] {
  const startOfDay = new Date(now);
  startOfDay.setHours(0, 0, 0, 0);
  const day = 86_400_000;
  const groups = new Map<string, ChatInfo[]>();
  for (const c of sortChats(list)) {
    let label: string;
    if (c.pinned) label = "Pinned";
    else if (c.updatedAt >= startOfDay.getTime()) label = "Today";
    else if (c.updatedAt >= startOfDay.getTime() - day) label = "Yesterday";
    else if (c.updatedAt >= startOfDay.getTime() - 7 * day) label = "Previous 7 days";
    else if (c.updatedAt >= startOfDay.getTime() - 30 * day) label = "Previous 30 days";
    else label = new Date(c.updatedAt).toLocaleDateString(undefined, { month: "long", year: "numeric" });
    groups.set(label, [...(groups.get(label) ?? []), c]);
  }
  return [...groups].map(([label, chats]) => ({ label, chats }));
}

// ---------- While an answer is being written ----------

let busy = false;
const busyListeners = new Set<() => void>();

/** Set by the chat engine while an answer is streaming: switching chats waits until it's done. */
export function setChatBusy(value: boolean): void {
  busy = value;
  busyListeners.forEach((l) => l());
}

export function useChatBusy(): boolean {
  return useSyncExternalStore(
    (l) => {
      busyListeners.add(l);
      return () => busyListeners.delete(l);
    },
    () => busy,
    () => false,
  );
}

// ---------- The single chat from before chat history ----------

/**
 * Moves the old single chat ("chat", with the summary that lived in memory)
 * into a saved conversation, once. Run by the account layer after loading.
 */
export function migrateSingleChat(memory: LocalStore<MemoryState>): void {
  const raw = readItem("synqai:chat");
  if (raw === null) return;
  let messages: UiMessage[] = [];
  try {
    const value = JSON.parse(raw);
    if (Array.isArray(value)) messages = value;
  } catch {
    // unreadable: nothing to keep
  }
  if (messages.length > 0) {
    const id = newChatId();
    const summary = memory.get().summary;
    const first = messages.find((m) => m.role === "user");
    const createdAt = messages[0]?.createdAt ?? Date.now();
    const updatedAt = messages.at(-1)?.createdAt ?? Date.now();
    writeItem(docKey(id), JSON.stringify({ messages, summary } satisfies ChatDoc));
    chatIndexStore.set((index) => ({
      current: id,
      list: [
        {
          id,
          title: first ? titleFrom(first.content, first.files?.[0]?.name) : "Earlier chat",
          preview: first?.content.replace(/\s+/g, " ").trim().slice(0, PREVIEW_CHARS),
          createdAt,
          updatedAt,
        },
        ...index.list,
      ],
    }));
  }
  if (memory.get().summary) memory.set((m) => ({ ...m, summary: null }));
  writeItem("synqai:chat", null);
}

/** For tests: forget cached parses and load states. */
export function resetChatsForTests(): void {
  parsed.clear();
  loadState.clear();
  busy = false;
}
