import { describe, expect, it } from "vitest";
import { buildImproveMessages, clarityHint, clarityIssues, cleanImproved } from "./optimize";

describe("buildImproveMessages", () => {
  it("tells the model to rewrite, not answer, in the chosen style", () => {
    const [system, user] = buildImproveMessages("explain normalization", "structured");
    expect(system.role).toBe("system");
    expect(system.content).toContain("Do NOT answer the question");
    expect(system.content).toContain("Style: structured");
    expect(user.content).toContain("<draft>\nexplain normalization\n</draft>");
    expect(user.content).not.toContain("<conversation>");
  });

  it("adds the last few messages, shortened, so 'this' can be resolved", () => {
    const long = "x".repeat(2000);
    const recent = [
      { role: "system" as const, content: "system prompt" },
      { role: "user" as const, content: "old 1" },
      { role: "assistant" as const, content: "old 2" },
      { role: "user" as const, content: "What is 2NF?" },
      { role: "assistant" as const, content: long },
      { role: "user" as const, content: "And 3NF?" },
      { role: "assistant" as const, content: "3NF removes transitive dependencies." },
    ];
    const [, user] = buildImproveMessages("explain this with an example", "specific", recent);
    expect(user.content).toContain("User: What is 2NF?");
    expect(user.content).toContain("Assistant: 3NF removes transitive dependencies.");
    expect(user.content).not.toContain("old 1");
    expect(user.content).not.toContain("system prompt");
    expect(user.content).not.toContain("x".repeat(700));
  });
});

describe("cleanImproved", () => {
  it.each([
    ["Improved prompt: Explain 3NF with an example.", "Explain 3NF with an example."],
    ["**Rewritten prompt:** Explain 3NF.", "Explain 3NF."],
    ['"Explain 3NF to a second-year student."', "Explain 3NF to a second-year student."],
    ["```\nExplain 3NF.\n```", "Explain 3NF."],
    ["<draft>\nExplain 3NF.\n</draft>", "Explain 3NF."],
    ["  Explain 3NF.\n", "Explain 3NF."],
  ])("%j becomes %j", (input, out) => {
    expect(cleanImproved(input)).toBe(out);
  });

  it("keeps a structured prompt intact", () => {
    const s = "Goal: understand 3NF.\n\nCover:\n- definition\n- an example";
    expect(cleanImproved(s)).toBe(s);
  });
});

describe("clarityIssues", () => {
  it("is quiet for a clear question", () => {
    expect(clarityIssues("Explain the difference between 2NF and 3NF with an example table")).toEqual([]);
    expect(clarityIssues("")).toEqual([]);
  });

  it("flags very short drafts", () => {
    expect(clarityIssues("dbms normalization")).toContain("too_short");
  });

  it("flags 'this' with nothing before it, but not once there is a conversation", () => {
    expect(clarityIssues("explain this please in simple words")).toContain("vague_reference");
    expect(clarityIssues("explain this please in simple words", true)).not.toContain("vague_reference");
  });

  it("flags a statement with no clear ask", () => {
    expect(clarityIssues("my exam is on operating systems tomorrow morning")).toEqual(["no_question"]);
  });

  it("gives one short hint, the most useful first", () => {
    expect(clarityHint(["too_short", "vague_reference"])).toMatch(/“This” or “it”/);
    expect(clarityHint(["too_short"])).toMatch(/Short questions/);
    expect(clarityHint([])).toBeNull();
  });
});
