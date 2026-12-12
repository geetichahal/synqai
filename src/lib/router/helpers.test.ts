import { describe, expect, it } from "vitest";
import type { ChatMessage } from "../providers/types";
import { costUsd, SpendTracker } from "./cost";
import { estimateMessages, estimateTokens, MESSAGE_OVERHEAD } from "./tokens";
import { trimToFit } from "./trim";

describe("estimateTokens", () => {
  it("counts about 4 English characters per token", () => {
    expect(estimateTokens("a".repeat(400))).toBe(100);
  });

  it("counts each non-English character as a token, to be safe", () => {
    expect(estimateTokens("नमस्ते")).toBe(6);
    expect(estimateTokens("hi 🚀")).toBe(2); // "hi " = 1, emoji = 1
  });

  it("adds a small overhead per message", () => {
    expect(estimateMessages([{ role: "user", content: "" }])).toBe(MESSAGE_OVERHEAD);
  });
});

describe("trimToFit", () => {
  const msg = (role: ChatMessage["role"], words: number): ChatMessage => ({ role, content: "word ".repeat(words) });
  // Each 40-word message is about 50 + 4 tokens.
  const history: ChatMessage[] = [
    msg("system", 4),
    msg("user", 40),
    msg("assistant", 40),
    msg("user", 40),
    msg("assistant", 40),
    msg("user", 40),
  ];

  it("keeps everything when it fits", () => {
    expect(trimToFit(history, 10_000)).toEqual({ messages: history, dropped: 0 });
  });

  it("drops the oldest messages first and keeps the system prompt", () => {
    const result = trimToFit(history, 180)!;
    expect(result.messages[0].role).toBe("system");
    expect(result.messages.at(-1)).toBe(history.at(-1));
    expect(estimateMessages(result.messages)).toBeLessThanOrEqual(180);
    expect(result.dropped).toBeGreaterThan(0);
  });

  it("never starts the conversation with an assistant message", () => {
    for (const budget of [100, 130, 180, 240]) {
      const result = trimToFit(history, budget);
      if (result) expect(result.messages.find((m) => m.role !== "system")?.role).toBe("user");
    }
  });

  it("returns null when even the newest message is too big", () => {
    expect(trimToFit(history, 20)).toBeNull();
  });
});

describe("costUsd", () => {
  const opus = { inputPerMillion: 4, outputPerMillion: 20 };
  const haiku = {
    inputPerMillion: 0.1,
    outputPerMillion: 0.5,
    longPrompt: { aboveInputTokens: 100_000, inputPerMillion: 0.5, outputPerMillion: 2.5 },
  };

  it("prices input and output separately", () => {
    expect(costUsd(opus, { inputTokens: 1_000, outputTokens: 500 })).toBeCloseTo(0.014);
  });

  it("uses the long-prompt price above the threshold", () => {
    expect(costUsd(haiku, { inputTokens: 100_000, outputTokens: 0 })).toBeCloseTo(0.01);
    expect(costUsd(haiku, { inputTokens: 100_001, outputTokens: 0 })).toBeCloseTo(0.05);
  });
});

describe("SpendTracker", () => {
  it("adds up spend and starts again each month", () => {
    let now = Date.parse("2026-12-31T23:00:00Z");
    const spend = new SpendTracker({ now: () => now });
    spend.add(0.25);
    spend.add(0.5);
    expect(spend.spentThisMonth()).toBeCloseTo(0.75);

    now = Date.parse("2027-01-01T01:00:00Z");
    expect(spend.spentThisMonth()).toBe(0);
    spend.add(0.1);
    expect(spend.getState()).toEqual({ month: "2027-01", spentUsd: 0.1 });
  });
});
