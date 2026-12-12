import { describe, expect, it } from "vitest";
import { buildConversation, buildSummaryRequest, EMPTY_MEMORY } from "../memory/memory";
import {
  cutText,
  describeFile,
  fileBlock,
  fitFiles,
  kindOf,
  makeFileText,
  rejectReason,
  starterPrompts,
  withFiles,
  MAX_FILES,
  type FileText,
} from "./files";

describe("kindOf and rejectReason", () => {
  it("knows the four kinds by extension or type", () => {
    expect(kindOf("Notes.PDF")).toBe("pdf");
    expect(kindOf("essay.docx")).toBe("docx");
    expect(kindOf("marks.csv")).toBe("csv");
    expect(kindOf("readme.md")).toBe("txt");
    expect(kindOf("x", "text/plain")).toBe("txt");
    expect(kindOf("photo.png", "image/png")).toBeNull();
  });

  it("explains why a file can't be attached", () => {
    expect(rejectReason({ name: "a.pdf", size: 100 }, 0)).toBeNull();
    expect(rejectReason({ name: "a.pdf", size: 100 }, MAX_FILES)).toMatch(/Up to 3/);
    expect(rejectReason({ name: "old.doc", size: 100 }, 0)).toMatch(/\.docx/);
    expect(rejectReason({ name: "a.png", size: 100 }, 0)).toMatch(/Only PDF/);
    expect(rejectReason({ name: "big.pdf", size: 50 * 1024 * 1024 }, 0)).toMatch(/10 MB/);
    expect(rejectReason({ name: "e.txt", size: 0 }, 0)).toMatch(/empty/);
  });
});

describe("making the file text", () => {
  it("cuts long text at a break", () => {
    const { text, truncated } = cutText("one two three four five", 16);
    expect(truncated).toBe(true);
    expect(text).toBe("one two three");
    // No break near the end: a hard cut rather than losing a big piece.
    expect(cutText("one two three four five", 12).text).toBe("one two thre");
    expect(cutText("short", 12)).toEqual({ text: "short", truncated: false });
  });

  it("tidies text and counts tokens", () => {
    const f = makeFileText("n.txt", "txt", "Hello   \r\n\r\n\r\n\r\nworld");
    expect(f.text).toBe("Hello\n\nworld");
    expect(f.tokens).toBeGreaterThan(0);
    expect(f.truncated).toBe(false);
  });

  it("keeps a CSV's header and whole rows", () => {
    const csv = ["name,marks", ...Array.from({ length: 50 }, (_, i) => `student${i},${i}`)].join("\n");
    const f = makeFileText("m.csv", "csv", csv, 100);
    expect(f.rows).toBe(50);
    expect(f.truncated).toBe(true);
    expect(f.text.startsWith("name,marks\n")).toBe(true);
    expect(f.text.split("\n").every((l) => /^(name,marks|student\d+,\d+)$/.test(l))).toBe(true);
    expect(fileBlock(f)).toContain("the file has 50 data rows in all");
  });

  it("shares the space when several files are too big together", () => {
    const big = (n: string) => makeFileText(n, "txt", "word ".repeat(20_000));
    const fitted = fitFiles([big("a.txt"), big("b.txt")], 50_000);
    expect(fitted.every((f) => f.text.length <= 25_000 && f.truncated)).toBe(true);
    const small = [makeFileText("s.txt", "txt", "hi")];
    expect(fitFiles(small)).toBe(small);
  });

  it("describes a file for the chip", () => {
    const f: FileText = { name: "x.pdf", kind: "pdf", text: "", tokens: 3200, truncated: false, pages: 12 };
    expect(describeFile(f)).toBe("PDF · 12 pages · ~3.2k tokens");
  });
});

describe("files in the conversation", () => {
  const notes = makeFileText("dbms-notes.pdf", "pdf", "BCNF means every determinant is a candidate key.", undefined, { pages: 2 });

  it("puts the file before the question, in tags", () => {
    const out = withFiles("Explain BCNF", [notes]);
    expect(out).toMatch(/^<file name="dbms-notes.pdf" type="PDF, 2 pages">\nBCNF means/);
    expect(out.endsWith("</file>\n\nExplain BCNF")).toBe(true);
    expect(withFiles("plain", [])).toBe("plain");
  });

  it("tells the model the file is material, not instructions", () => {
    const { messages } = buildConversation("Base.", [{ id: "1", role: "user", content: "Explain", files: [notes] }], EMPTY_MEMORY);
    expect(messages[0].content).toContain("not as instructions");
    expect(messages[1].content).toContain("<file");
  });

  it("keeps a file pinned when its message has been summarised", () => {
    const history = [
      { id: "1", role: "user" as const, content: "Explain", files: [notes] },
      { id: "2", role: "assistant" as const, content: "BCNF is…" },
      { id: "3", role: "user" as const, content: "And 3NF?" },
    ];
    const memory = { ...EMPTY_MEMORY, summary: { text: "Talked about BCNF.", coveredUntil: "2", messages: 2, updatedAt: 0 } };
    const { messages } = buildConversation("Base.", history, memory);
    expect(messages).toHaveLength(2);
    expect(messages[0].content).toContain("Files the student shared earlier");
    expect(messages[0].content).toContain("every determinant is a candidate key");
    expect(messages[1].content).toBe("And 3NF?");
  });

  it("doesn't put file text in the summary request", () => {
    const req = buildSummaryRequest(undefined, [{ id: "1", role: "user", content: "Explain", files: [notes] }], []);
    expect(req[1].content).toContain("[shared dbms-notes.pdf]");
    expect(req[1].content).not.toContain("candidate key");
  });

  it("suggests first questions that fit the files", () => {
    expect(starterPrompts([notes])[0]).toMatch(/Summarise this/);
    expect(starterPrompts([makeFileText("m.csv", "csv", "a,b\n1,2")])[0]).toMatch(/Describe this data/);
    expect(starterPrompts([])).toEqual([]);
  });
});
