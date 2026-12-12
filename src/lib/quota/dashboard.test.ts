import { describe, expect, it } from "vitest";
import { CATALOG } from "../providers/catalog";
import { ProviderError } from "../providers/errors";
import { addActivity, buildBuckets, hourStart, hourlyUsage, HOUR, niceMax, summarize, switchesSince, type ActivityEntry } from "./dashboard";
import { MINUTE, QuotaTracker, emptyState } from "./tracker";

const NOW = Date.parse("2026-12-12T10:30:00Z");
const GROQ_70B = "llama-3.3-70b-versatile";

function trackerAt(t: number, tracker = new QuotaTracker({ now: () => t })) {
  return new QuotaTracker({ state: tracker.getState(), now: () => t });
}

describe("buildBuckets", () => {
  it("shows only free providers the student has a key for", () => {
    const views = buildBuckets(CATALOG, { groq: "k", anthropic: "k" }, emptyState(), NOW);
    expect(views.map((v) => v.key)).toEqual([
      "groq/llama-3.3-70b-versatile",
      "groq/openai/gpt-oss-120b",
      "groq/llama-3.1-8b-instant",
    ]);
    expect(views.every((v) => !v.shared && v.models.length === 1)).toBe(true);
  });

  it("makes one card for a provider-wide allowance", () => {
    const [nvidia] = buildBuckets(CATALOG, { nvidia: "k" }, emptyState(), NOW);
    expect(nvidia.key).toBe("nvidia");
    expect(nvidia.shared).toBe(true);
    expect(nvidia.models).toHaveLength(3);
    expect(nvidia.meters.map((m) => m.label)).toEqual(["Requests per minute"]);
  });

  it("leaves out models that are switched off or not on the key", () => {
    const skip = new Set(["groq/openai/gpt-oss-120b", "groq/llama-3.1-8b-instant"]);
    const views = buildBuckets(CATALOG, { groq: "k" }, emptyState(), NOW, skip);
    expect(views.map((v) => v.key)).toEqual(["groq/llama-3.3-70b-versatile"]);
  });

  it("fills meters and says when the oldest use leaves each window", () => {
    let t = NOW - 10 * MINUTE;
    const tracker = new QuotaTracker({ now: () => t });
    tracker.recordSuccess("groq", GROQ_70B, { inputTokens: 300, outputTokens: 200 });
    t = NOW - 30_000;
    tracker.recordSuccess("groq", GROQ_70B, { inputTokens: 100, outputTokens: 0 });

    const [view] = buildBuckets(CATALOG, { groq: "k" }, tracker.getState(), NOW);
    const byLabel = Object.fromEntries(view.meters.map((m) => [m.label, m]));
    expect(byLabel["Requests per minute"]).toMatchObject({ used: 1, limit: 30, freesAt: NOW + 30_000 });
    expect(byLabel["Requests today"]).toMatchObject({ used: 2, limit: 1000, freesAt: NOW - 10 * MINUTE + 24 * 60 * MINUTE });
    expect(byLabel["Tokens per minute"].used).toBe(100);
    expect(byLabel["Tokens today"].used).toBe(600);
  });

  it("carries the tracker's state, such as a cooldown", () => {
    const tracker = new QuotaTracker({ now: () => NOW });
    tracker.recordError("groq", GROQ_70B, new ProviderError("rate_limit", "slow down", { retryAfterMs: 20_000 }));
    const [view] = buildBuckets(CATALOG, { groq: "k" }, tracker.getState(), NOW);
    expect(view.status.state).toBe("cooling_down");
    expect(view.status.availableAt).toBe(NOW + 20_000);
  });
});

describe("summarize", () => {
  it("counts ready models and requests left today", () => {
    const tracker = new QuotaTracker({ now: () => NOW });
    tracker.recordSuccess("gemini", "gemini-3.5-flash-lite", { inputTokens: 10, outputTokens: 10 });
    tracker.recordError("groq", GROQ_70B, new ProviderError("rate_limit", "slow down", { retryAfterMs: 20_000 }));
    const views = buildBuckets(CATALOG, { gemini: "k", groq: "k" }, tracker.getState(), NOW);
    const s = summarize(views);
    expect(s.modelsTotal).toBe(4);
    expect(s.modelsReady).toBe(3);
    const groqDaily = views.filter((v) => v.provider === "groq").reduce((n, v) => n + (v.status.limits.requestsPerDay ?? 0), 0);
    expect(s.requestsLeftToday).toBe(999 + groqDaily);
    expect(s.requestsLeftIsLowerBound).toBe(false);
  });

  it("says the count is a lower bound when some daily limit is unknown", () => {
    const s = summarize(buildBuckets(CATALOG, { nvidia: "k" }, emptyState(), NOW));
    expect(s.requestsLeftToday).toBe(0);
    expect(s.requestsLeftIsLowerBound).toBe(true);
  });

  it("leaves rejected keys out of the requests left", () => {
    const tracker = new QuotaTracker({ now: () => NOW });
    tracker.recordError("gemini", "gemini-3.5-flash-lite", new ProviderError("auth", "bad key"));
    const s = summarize(buildBuckets(CATALOG, { gemini: "k" }, tracker.getState(), NOW));
    expect(s).toEqual({ modelsReady: 0, modelsTotal: 1, requestsLeftToday: 0, requestsLeftIsLowerBound: false });
  });
});

describe("hourlyUsage", () => {
  it("buckets requests into clock hours by provider, current hour last", () => {
    let t = NOW;
    const tracker = new QuotaTracker({ now: () => t });
    tracker.recordSuccess("groq", GROQ_70B, { inputTokens: 1, outputTokens: 1 });
    tracker.recordSuccess("groq", "openai/gpt-oss-120b", { inputTokens: 1, outputTokens: 1 });
    tracker.recordSuccess("nvidia", "z-ai/glm-5.3-flash", { inputTokens: 1, outputTokens: 1 });
    t = NOW - 3 * HOUR;
    tracker.recordSuccess("gemini", "gemini-3.5-flash-lite", { inputTokens: 1, outputTokens: 1 });

    const slots = hourlyUsage(trackerAt(NOW, tracker).getState(), NOW);
    expect(slots).toHaveLength(24);
    expect(slots[23].start).toBe(hourStart(NOW));
    expect(slots[23]).toMatchObject({ total: 3, requests: { groq: 2, nvidia: 1 } });
    expect(slots[20]).toMatchObject({ total: 1, requests: { gemini: 1 } });
    expect(slots.reduce((n, s) => n + s.total, 0)).toBe(4);
  });

  it("drops events from before the first hour shown", () => {
    const state = emptyState();
    state.events["gemini/gemini-3.5-flash-lite"] = [{ t: hourStart(NOW) - 24 * HOUR, tokens: 5 }];
    expect(hourlyUsage(state, NOW).every((s) => s.total === 0)).toBe(true);
  });
});

describe("activity log", () => {
  const entry = (t: number, outcome: ActivityEntry["outcome"]): ActivityEntry => ({ t, provider: "groq", model: GROQ_70B, outcome });

  it("keeps only the newest entries", () => {
    let log: ActivityEntry[] = [];
    for (let i = 0; i < 5; i++) log = addActivity(log, entry(i, "answered"), 3);
    expect(log.map((e) => e.t)).toEqual([2, 3, 4]);
  });

  it("counts switches in a window", () => {
    const log = [entry(1, "switched"), entry(5, "switched"), entry(6, "answered"), entry(9, "switched")];
    expect(switchesSince(log, 4)).toBe(2);
  });
});

describe("niceMax", () => {
  it("rounds up to an even step of a power of ten, so the middle tick is whole", () => {
    expect([0, 1, 3, 7, 10, 11, 26, 480].map(niceMax)).toEqual([1, 1, 4, 8, 10, 20, 40, 600]);
  });
});
