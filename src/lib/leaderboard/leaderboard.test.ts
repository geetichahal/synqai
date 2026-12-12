import { describe, expect, it } from "vitest";
import {
  addRuns,
  bestByTopic,
  buildLeaderboard,
  median,
  moveToFront,
  outcomeOf,
  pickWinner,
  rateRun,
  speedOf,
  topicOf,
  type RunRecord,
} from "./leaderboard";

let n = 0;
const run = (over: Partial<RunRecord>): RunRecord => ({
  id: `m${n++}`,
  t: 1000,
  provider: "gemini",
  model: "a",
  topic: "general",
  outcome: "answered",
  firstTokenMs: 500,
  ...over,
});
const many = (k: number, over: Partial<RunRecord>) => Array.from({ length: k }, () => run(over));

describe("topicOf", () => {
  it("spots code, maths and writing questions", () => {
    expect(topicOf("Why does my Python loop never end?")).toBe("code");
    expect(topicOf("```js\nconsole.log(1)\n```")).toBe("code");
    expect(topicOf("Difference between C++ and C?")).toBe("code");
    expect(topicOf("Solve x^2 - 4 = 0")).toBe("maths");
    expect(topicOf("What is 12 * 7?")).toBe("maths");
    expect(topicOf("Find the derivative of sin x")).toBe("maths");
    expect(topicOf("Write an email to my professor asking for an extension")).toBe("writing");
    expect(topicOf("Summarise the French revolution")).toBe("writing");
    expect(topicOf("What should I eat before an exam?")).toBe("general");
  });
});

describe("recording", () => {
  it("does not blame the model for quota, keys or long chats", () => {
    expect(outcomeOf("rate_limit")).toBe("limited");
    expect(outcomeOf("server")).toBe("failed");
    expect(outcomeOf("network")).toBe("failed");
    expect(outcomeOf("auth")).toBeNull();
    expect(outcomeOf("context_length")).toBeNull();
  });

  it("measures speed only on answers long enough to mean anything", () => {
    expect(speedOf({ start: 0, first: 400, end: 2400, outputTokens: 100 })).toEqual({ firstTokenMs: 400, tokensPerSec: 50 });
    expect(speedOf({ start: 0, first: 400, end: 500, outputTokens: 100 })).toEqual({ firstTokenMs: 400 });
    expect(speedOf({ start: 0, first: 400, end: 2400, outputTokens: 5 })).toEqual({ firstTokenMs: 400 });
    expect(speedOf({ start: 0, end: 10, outputTokens: 0 })).toEqual({});
  });

  it("keeps the newest records", () => {
    const log = addRuns(many(3, {}), many(2, {}), 4);
    expect(log).toHaveLength(4);
  });

  it("sets, changes and removes a vote", () => {
    const log = [run({ id: "x" })];
    expect(rateRun(log, "x", 1)[0].rating).toBe(1);
    expect(rateRun(rateRun(log, "x", 1), "x", -1)[0].rating).toBe(-1);
    expect(rateRun(rateRun(log, "x", 1), "x", undefined)[0]).not.toHaveProperty("rating");
  });

  it("marks the compare pick as the round's winner", () => {
    const log = [run({ id: "r:0", round: "r" }), run({ id: "r:1", round: "r" }), run({ id: "r:x0", round: "r", outcome: "failed" })];
    const picked = pickWinner(log, "r", "r:1");
    expect(picked.map((r) => r.won)).toEqual([false, true, undefined]);
    // Changing their mind moves the win.
    expect(pickWinner(picked, "r", "r:0").map((r) => r.won)).toEqual([true, false, undefined]);
  });
});

describe("buildLeaderboard", () => {
  it("ranks liked, reliable, quick models first", () => {
    const log = [
      ...many(4, { model: "good", rating: 1, firstTokenMs: 400 }),
      ...many(4, { model: "slow", firstTokenMs: 1600 }),
      ...many(4, { model: "bad", rating: -1, firstTokenMs: 400 }),
      run({ model: "bad", outcome: "failed" }),
    ];
    const rows = buildLeaderboard(log);
    expect(rows.map((r) => r.model)).toEqual(["good", "slow", "bad"]);
    const good = rows[0];
    expect(good.up).toBe(4);
    expect(good.satisfaction).toBeCloseTo(5 / 6);
    expect(good.speed).toBe(1);
    expect(rows[1].speed).toBeCloseTo(0.76); // 1.2 s slower: 1 - 1200 / 5000
    expect(rows[2].failed).toBe(1);
    expect(rows[2].reliability).toBeCloseTo(5 / 7); // (4 + 1) / (4 + 1 + 2)
  });

  it("doesn't hold running out of quota against a model", () => {
    const rows = buildLeaderboard([...many(3, { model: "a" }), ...many(5, { model: "a", outcome: "limited" })]);
    expect(rows[0].limited).toBe(5);
    // Same as with no quota trouble at all.
    expect(rows[0].reliability).toBe(buildLeaderboard(many(3, { model: "a" }))[0].reliability);
  });

  it("counts compare wins as votes", () => {
    const log = [
      ...many(3, { model: "a", round: "r", won: true }),
      ...many(3, { model: "b", round: "r", won: false }),
    ];
    const [a, b] = buildLeaderboard(log, {}, "satisfaction");
    expect(a.model).toBe("a");
    expect(a.wins).toBe(3);
    expect(b.rounds).toBe(3);
    expect(b.wins).toBe(0);
  });

  it("keeps models with too few answers unranked, at the bottom", () => {
    const rows = buildLeaderboard([...many(2, { model: "new", rating: 1 }), ...many(3, { model: "old" })]);
    expect(rows.map((r) => [r.model, r.ranked])).toEqual([
      ["old", true],
      ["new", false],
    ]);
  });

  it("filters by topic and time", () => {
    const log = [...many(3, { model: "coder", topic: "code", t: 50 }), ...many(3, { model: "writer", topic: "writing", t: 500 })];
    expect(buildLeaderboard(log, { topic: "code" }).map((r) => r.model)).toEqual(["coder"]);
    expect(buildLeaderboard(log, { since: 100 }).map((r) => r.model)).toEqual(["writer"]);
    const best = bestByTopic(log);
    expect(best.code?.model).toBe("coder");
    expect(best.maths).toBeUndefined();
  });

  it("can rank by one measure", () => {
    const log = [...many(3, { model: "quick", firstTokenMs: 200, rating: -1 }), ...many(3, { model: "liked", firstTokenMs: 900, rating: 1 })];
    expect(buildLeaderboard(log, {}, "speed")[0].model).toBe("quick");
    expect(buildLeaderboard(log, {}, "satisfaction")[0].model).toBe("liked");
  });

  it("gives median speed figures", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBeUndefined();
  });
});

describe("moveToFront", () => {
  it("puts the model first in Auto order", () => {
    const order = [
      { provider: "groq" as const, model: "x" },
      { provider: "gemini" as const, model: "a" },
    ];
    expect(moveToFront(order, { provider: "gemini", model: "a" })).toEqual([
      { provider: "gemini", model: "a" },
      { provider: "groq", model: "x" },
    ]);
  });
});
