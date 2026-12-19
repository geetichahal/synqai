import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  chatIndexStore,
  chatMessages,
  chatStore,
  deleteAllChats,
  deleteChat,
  getDoc,
  getSummary,
  groupChats,
  memoryFor,
  migrateSingleChat,
  newChat,
  openStatus,
  renameChat,
  resetChatsForTests,
  searchChats,
  setSummary,
  sortChats,
  titleFrom,
  togglePin,
  type ChatInfo,
} from "./chats";
import { accountStorage, memoryStore, readItem, writeItem, type UiMessage } from "./store";

const msg = (role: "user" | "assistant", content: string, createdAt = 1): UiMessage => ({ id: crypto.randomUUID(), role, content, createdAt });

beforeEach(() => {
  accountStorage.memory.clear();
  resetChatsForTests();
});

describe("titles", () => {
  it("uses the first line of the first question, without Markdown marks", () => {
    expect(titleFrom("## Explain **osmosis**\nwith an example")).toBe("Explain osmosis");
  });
  it("shortens long questions", () => {
    const t = titleFrom("a".repeat(100));
    expect(t.length).toBeLessThanOrEqual(60);
    expect(t.endsWith("…")).toBe(true);
  });
  it("falls back to the file name for a file-only question", () => {
    expect(titleFrom("   ", "notes.pdf")).toBe("About notes.pdf");
  });
});

describe("a new chat", () => {
  it("gets a row and a list entry only when the first message is written", () => {
    newChat();
    expect(chatIndexStore.get().list).toHaveLength(0);
    chatStore.set((prev) => [...prev, msg("user", "What is TCP?")]);
    const { list, current } = chatIndexStore.get();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: current, title: "What is TCP?", preview: "What is TCP?" });
    expect(getDoc(current!)!.messages).toHaveLength(1);
  });

  it("'New chat' keeps the old one in the list and shows an empty screen", () => {
    chatStore.set([msg("user", "first chat")]);
    const first = chatIndexStore.get().current;
    newChat();
    expect(chatStore.get()).toEqual([]);
    chatStore.set([msg("user", "second chat")]);
    const titles = chatIndexStore.get().list.map((c) => c.title);
    expect(titles).toEqual(["second chat", "first chat"]);
    expect(getDoc(first!)!.messages[0].content).toBe("first chat");
  });
});

describe("answers land in the chat they were asked in", () => {
  it("writes to a bound chat even after another chat is opened", () => {
    chatStore.set([msg("user", "chat A question")]);
    const a = chatIndexStore.get().current!;
    const bound = chatMessages(a);
    newChat();
    chatStore.set([msg("user", "chat B question")]);
    bound.set((prev) => [...prev, msg("assistant", "answer for A")]);
    expect(getDoc(a)!.messages.map((m) => m.content)).toEqual(["chat A question", "answer for A"]);
    expect(chatStore.get().map((m) => m.content)).toEqual(["chat B question"]);
  });
});

describe("a chat that hasn't loaded yet", () => {
  it("is reported as loading, and a write can't replace it", () => {
    chatIndexStore.set({ list: [{ id: "saved-chat-1", title: "Old", createdAt: 1, updatedAt: 1 }], current: "saved-chat-1" });
    expect(openStatus()).toEqual({ id: "saved-chat-1", status: "loading" });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    chatStore.set([msg("user", "would wipe the old chat")]);
    warn.mockRestore();
    expect(readItem("synqai:chat:saved-chat-1")).toBeNull();
  });
});

describe("memory summary per chat", () => {
  it("each chat keeps its own summary; notes stay shared", () => {
    chatStore.set([msg("user", "chat A")]);
    const a = chatIndexStore.get().current!;
    setSummary(a, () => ({ text: "A's summary", coveredUntil: "x", messages: 4, updatedAt: 1 }));
    newChat();
    chatStore.set([msg("user", "chat B")]);
    const b = chatIndexStore.get().current!;
    expect(getSummary(b)).toBeNull();
    expect(getSummary(a)!.text).toBe("A's summary");
    const memory = { enabled: true, notes: [{ id: "n", text: "3rd-year CSE", source: "user" as const, createdAt: 1 }], summary: null };
    expect(memoryFor(memory, a)).toMatchObject({ notes: memory.notes, summary: { text: "A's summary" } });
  });
});

describe("rename, pin, delete", () => {
  it("a renamed chat keeps its name when more messages arrive", () => {
    chatStore.set([msg("user", "q1")]);
    const id = chatIndexStore.get().current!;
    renameChat(id, "  DBMS   exam prep ");
    chatStore.set((prev) => [...prev, msg("assistant", "a1")]);
    expect(chatIndexStore.get().list[0]).toMatchObject({ title: "DBMS exam prep", renamed: true });
  });

  it("pinned chats sort first", () => {
    const list: ChatInfo[] = [
      { id: "a", title: "old pinned", createdAt: 1, updatedAt: 1, pinned: true },
      { id: "b", title: "newest", createdAt: 3, updatedAt: 3 },
      { id: "c", title: "middle", createdAt: 2, updatedAt: 2 },
    ];
    expect(sortChats(list).map((c) => c.id)).toEqual(["a", "b", "c"]);
    chatIndexStore.set({ list, current: null });
    togglePin("a");
    expect(chatIndexStore.get().list.find((c) => c.id === "a")!.pinned).toBe(false);
  });

  it("deleting the open chat removes its row and shows a new chat", () => {
    chatStore.set([msg("user", "to delete")]);
    const id = chatIndexStore.get().current!;
    deleteChat(id);
    expect(readItem(`synqai:chat:${id}`)).toBeNull();
    expect(chatIndexStore.get()).toEqual({ list: [], current: null });
  });

  it("delete all removes every row", () => {
    chatStore.set([msg("user", "one")]);
    newChat();
    chatStore.set([msg("user", "two")]);
    deleteAllChats();
    expect([...accountStorage.memory.keys()].filter((k) => k.startsWith("synqai:chat:"))).toEqual([]);
    expect(chatIndexStore.get().list).toEqual([]);
  });
});

describe("search and groups", () => {
  const now = new Date("2026-12-19T15:00:00").getTime();
  const day = 86_400_000;
  const list: ChatInfo[] = [
    { id: "1", title: "Binary search", preview: "Write binary search in Python", createdAt: now, updatedAt: now - 1000 },
    { id: "2", title: "TCP vs UDP", preview: "Compare TCP and UDP in a table", createdAt: now, updatedAt: now - day },
    { id: "3", title: "Photosynthesis", createdAt: now, updatedAt: now - 3 * day },
    { id: "4", title: "Old notes", createdAt: now, updatedAt: now - 60 * day, pinned: true },
    { id: "5", title: "Way back", createdAt: now, updatedAt: now - 90 * day },
  ];

  it("finds chats by title or first question, every word", () => {
    expect(searchChats(list, "python").map((c) => c.id)).toEqual(["1"]);
    expect(searchChats(list, "table udp").map((c) => c.id)).toEqual(["2"]);
    expect(searchChats(list, "  ")).toHaveLength(5);
  });

  it("groups by when they were last used, pinned first", () => {
    const labels = groupChats(list, now).map((g) => g.label);
    expect(labels.slice(0, 4)).toEqual(["Pinned", "Today", "Yesterday", "Previous 7 days"]);
    expect(labels).toHaveLength(5); // plus one month heading for the 90-day-old chat
  });
});

describe("moving the old single chat into history", () => {
  it("turns it into a saved chat with its summary, once", () => {
    writeItem("synqai:chat", JSON.stringify([msg("user", "Explain recursion", 100), msg("assistant", "Recursion is…", 200)]));
    memoryStore.set({ enabled: true, notes: [], summary: { text: "old summary", coveredUntil: "x", messages: 2, updatedAt: 1 } });
    migrateSingleChat(memoryStore);
    const { list, current } = chatIndexStore.get();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: current, title: "Explain recursion", createdAt: 100, updatedAt: 200 });
    expect(getDoc(current!)!.messages).toHaveLength(2);
    expect(getSummary(current)!.text).toBe("old summary");
    expect(memoryStore.get().summary).toBeNull();
    expect(readItem("synqai:chat")).toBeNull();
    migrateSingleChat(memoryStore);
    expect(chatIndexStore.get().list).toHaveLength(1);
  });

  it("does nothing for an account without an old chat", () => {
    migrateSingleChat(memoryStore);
    expect(chatIndexStore.get().list).toEqual([]);
  });
});
