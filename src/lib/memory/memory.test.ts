import { describe, expect, it } from "vitest";
import {
  buildConversation,
  buildSummaryRequest,
  EMPTY_MEMORY,
  KEEP_RECENT,
  MAX_NOTES,
  mergeNotes,
  messagesToFold,
  parseSummary,
  unsummarized,
  type MemoryNote,
  type MemoryState,
} from "./memory";

/** A chat of `n` messages, alternating student/tutor, each about `words` words. */
function chat(n: number, words = 300) {
  return Array.from({ length: n }, (_, i) => ({
    id: `m${i}`,
    role: (i % 2 === 0 ? "user" : "assistant") as "user" | "assistant",
    content: `message ${i} ` + "word ".repeat(words),
  }));
}
const note = (text: string, source: MemoryNote["source"] = "user"): MemoryNote => ({ id: text, text, source, createdAt: 0 });
let n = 0;
const newId = () => `id${n++}`;

describe("messagesToFold", () => {
  it("waits while the chat is short", () => {
    expect(messagesToFold(chat(KEEP_RECENT + 2, 50), EMPTY_MEMORY)).toBeNull();
  });

  it("folds older messages once they are big, keeping the last few in full from a student message", () => {
    const history = chat(14);
    const fold = messagesToFold(history, EMPTY_MEMORY)!;
    expect(fold.map((m) => m.id)).toEqual(history.slice(0, 8).map((m) => m.id));
    expect(history[fold.length].role).toBe("user");
  });

  it("only looks at messages after the current summary", () => {
    const history = chat(14);
    const memory: MemoryState = { ...EMPTY_MEMORY, summary: { text: "s", coveredUntil: "m7", messages: 8, updatedAt: 0 } };
    expect(messagesToFold(history, memory)).toBeNull();
    expect(unsummarized(history, memory.summary).map((m) => m.id)[0]).toBe("m8");
  });

  it("does nothing when memory is off", () => {
    expect(messagesToFold(chat(20), { ...EMPTY_MEMORY, enabled: false })).toBeNull();
  });
});

describe("buildConversation", () => {
  const history = chat(10, 5);

  it("puts notes and the summary in the one system message and sends only newer messages", () => {
    const memory: MemoryState = {
      enabled: true,
      notes: [note("Studies B.Tech CSE, 3rd year")],
      summary: { text: "Covered 1NF and 2NF.", coveredUntil: "m3", messages: 4, updatedAt: 0 },
    };
    const { messages, use } = buildConversation("BASE", history, memory);
    expect(messages.filter((m) => m.role === "system")).toHaveLength(1);
    expect(messages[0].content).toContain("BASE");
    expect(messages[0].content).toContain("- Studies B.Tech CSE, 3rd year");
    expect(messages[0].content).toContain("Covered 1NF and 2NF.");
    expect(messages.slice(1).map((m) => m.content.split(" ")[1])).toEqual(["4", "5", "6", "7", "8", "9"]);
    expect(use).toEqual({ notes: 1, summarized: 4 });
  });

  it("sends the full history and no memory when memory is off", () => {
    const memory: MemoryState = { enabled: false, notes: [note("x")], summary: { text: "s", coveredUntil: "m3", messages: 4, updatedAt: 0 } };
    const { messages, use } = buildConversation("BASE", history, memory);
    expect(messages[0].content).toBe("BASE");
    expect(messages).toHaveLength(11);
    expect(use).toEqual({ notes: 0, summarized: 0 });
  });

  it("falls back to the full history if the summarised message is gone", () => {
    const memory: MemoryState = { ...EMPTY_MEMORY, summary: { text: "s", coveredUntil: "deleted", messages: 4, updatedAt: 0 } };
    expect(buildConversation("B", history, memory).messages).toHaveLength(11);
  });
});

describe("summary request and reply", () => {
  it("includes the old summary, known facts and the new messages", () => {
    const [system, user] = buildSummaryRequest("Old summary.", chat(2, 3), [note("Exam on Friday")]);
    expect(system.content).toContain('{"summary": "...", "facts": ["..."]}');
    expect(system.content).toContain("Never include passwords");
    expect(user.content).toContain("<summary>\nOld summary.\n</summary>");
    expect(user.content).toContain("- Exam on Friday");
    expect(user.content).toContain("Student: message 0");
    expect(user.content).toContain("Tutor: message 1");
  });

  it("reads JSON even inside code fences or with extra text", () => {
    expect(parseSummary('```json\n{"summary": "Covered 3NF.", "facts": ["Has a DBMS exam on Friday", ""]}\n```')).toEqual({
      summary: "Covered 3NF.",
      facts: ["Has a DBMS exam on Friday"],
    });
    expect(parseSummary('Sure! {"summary":"S","facts":[]} Hope that helps')).toEqual({ summary: "S", facts: [] });
  });

  it("rejects unusable replies", () => {
    expect(parseSummary("no json here")).toBeNull();
    expect(parseSummary('{"summary": ""}')).toBeNull();
    expect(parseSummary('{"summary": 5}')).toBeNull();
    expect(parseSummary("{broken")).toBeNull();
  });
});

describe("mergeNotes", () => {
  it("adds new facts, skipping duplicates written differently", () => {
    const notes = mergeNotes([note("Studies B.Tech CSE")], ["studies b.tech  CSE!", "Prefers Python examples"], 5, newId);
    expect(notes.map((x) => x.text)).toEqual(["Studies B.Tech CSE", "Prefers Python examples"]);
    expect(notes[1]).toMatchObject({ source: "auto", createdAt: 5 });
  });

  it("never saves things that look like secrets", () => {
    const notes = mergeNotes([], ["Their password is hunter2", "Uses key gsk_abc123", "Card 4111111111111111", "Likes diagrams"], 0, newId);
    expect(notes.map((x) => x.text)).toEqual(["Likes diagrams"]);
  });

  it("keeps at most MAX_NOTES, dropping the oldest automatic ones before the student's own", () => {
    const start = [note("mine", "user"), ...Array.from({ length: MAX_NOTES - 1 }, (_, i) => note(`auto ${i}`, "auto"))];
    const notes = mergeNotes(start, ["newest fact"], 0, newId);
    expect(notes).toHaveLength(MAX_NOTES);
    expect(notes[0].text).toBe("mine");
    expect(notes.some((x) => x.text === "auto 0")).toBe(false);
    expect(notes.at(-1)!.text).toBe("newest fact");
  });
});
