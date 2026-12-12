import { beforeEach, describe, expect, it } from "vitest";
import { ProviderError } from "../providers/errors";
import { BASE_BACKOFF_MS, DAY, MINUTE, QuotaTracker, SERVER_COOLDOWN_MS } from "./tracker";

const START = Date.parse("2026-12-12T10:00:00Z");
let clock = START;
let tracker: QuotaTracker;

const GROQ_70B = "llama-3.3-70b-versatile"; // 30 rpm, 1000 rpd, 12k tpm, 100k tpd
const GROQ_8B = "llama-3.1-8b-instant";
const usage = (tokens: number) => ({ inputTokens: tokens, outputTokens: 0 });
const advance = (ms: number) => {
  clock += ms;
};

beforeEach(() => {
  clock = START;
  tracker = new QuotaTracker({ now: () => clock });
});

describe("counting", () => {
  it("starts ready with nothing used", () => {
    const s = tracker.status("groq", GROQ_70B);
    expect(s.state).toBe("ready");
    expect(s.fractionUsed).toBe(0);
    expect(s.bucket).toBe("groq/llama-3.3-70b-versatile");
  });

  it("predicts running out of requests per minute, and when it frees up", () => {
    for (let i = 0; i < 30; i++) {
      tracker.recordSuccess("groq", GROQ_70B, usage(10));
      advance(1_000);
    }
    const s = tracker.status("groq", GROQ_70B);
    expect(s.state).toBe("predicted_out");
    expect(s.availableAt).toBe(START + MINUTE); // when the first request leaves the window

    clock = s.availableAt!;
    expect(tracker.status("groq", GROQ_70B).state).not.toBe("predicted_out");
  });

  it("uses the size of the next request for token limits", () => {
    tracker.recordSuccess("groq", GROQ_70B, { inputTokens: 9_000, outputTokens: 2_000 });
    expect(tracker.status("groq", GROQ_70B, 500).state).toBe("low"); // 11k of 12k
    expect(tracker.status("groq", GROQ_70B, 2_000).state).toBe("predicted_out");
  });

  it("flags a request that can never fit the per-minute token limit", () => {
    expect(tracker.status("groq", GROQ_70B, 13_000).state).toBe("too_large");
  });

  it("tracks the daily limit over a rolling 24 hours", () => {
    for (let i = 0; i < 10; i++) {
      tracker.recordSuccess("groq", GROQ_70B, usage(10_000)); // 100k tpd reached
      advance(10 * MINUTE);
    }
    const s = tracker.status("groq", GROQ_70B, 100);
    expect(s.state).toBe("predicted_out");
    expect(s.availableAt).toBe(START + DAY);
  });

  it("keeps per-model allowances separate (Groq)", () => {
    for (let i = 0; i < 30; i++) tracker.recordSuccess("groq", GROQ_70B, usage(1));
    expect(tracker.status("groq", GROQ_70B).state).toBe("predicted_out");
    expect(tracker.status("groq", GROQ_8B).state).toBe("ready");
  });

  it("shares one allowance across a provider's models (OpenRouter)", () => {
    const a = "meta-llama/llama-3.3-70b-instruct:free";
    const b = "deepseek/deepseek-chat-v3-0324:free";
    for (let i = 0; i < 50; i++) {
      tracker.recordSuccess("openrouter", a, usage(1));
      advance(5_000);
    }
    expect(tracker.status("openrouter", b).state).toBe("predicted_out");
    expect(tracker.status("openrouter", b).bucket).toBe("openrouter");
  });

  it("treats models with no known limits as always ready", () => {
    for (let i = 0; i < 1_000; i++) tracker.recordSuccess("anthropic", "claude-opus-5-5", usage(1_000));
    expect(tracker.status("anthropic", "claude-opus-5-5").state).toBe("ready");
  });

  it("forgets events older than a day", () => {
    tracker.recordSuccess("groq", GROQ_70B, usage(10));
    advance(DAY + 1);
    tracker.recordSuccess("groq", GROQ_70B, usage(10));
    expect(tracker.getState().events["groq/llama-3.3-70b-versatile"]).toHaveLength(1);
  });
});

describe("errors and headers", () => {
  it("cools down for as long as a 429 says", () => {
    tracker.recordError("groq", GROQ_70B, new ProviderError("rate_limit", "429", { retryAfterMs: 20_000 }));
    const s = tracker.status("groq", GROQ_70B);
    expect(s.state).toBe("cooling_down");
    expect(s.availableAt).toBe(START + 20_000);
    advance(20_000);
    expect(tracker.status("groq", GROQ_70B).state).toBe("ready");
  });

  it("backs off longer after each 429 without a stated wait, and resets after a success", () => {
    const rateLimit = () => new ProviderError("rate_limit", "429");
    const waitAfter429 = () => {
      tracker.recordError("groq", GROQ_70B, rateLimit());
      const wait = tracker.status("groq", GROQ_70B).availableAt! - clock;
      advance(wait);
      return wait;
    };
    expect([waitAfter429(), waitAfter429(), waitAfter429()]).toEqual([
      BASE_BACKOFF_MS,
      BASE_BACKOFF_MS * 2,
      BASE_BACKOFF_MS * 4,
    ]);
    tracker.recordSuccess("groq", GROQ_70B, usage(1));
    expect(waitAfter429()).toBe(BASE_BACKOFF_MS);
  });

  it("cools down briefly after a server or network error", () => {
    tracker.recordError("nvidia", "meta/llama-3.3-70b-instruct", new ProviderError("server", "500"));
    const s = tracker.status("nvidia", "deepseek-ai/deepseek-v3.1"); // shared bucket
    expect(s.state).toBe("cooling_down");
    expect(s.availableAt).toBe(START + SERVER_COOLDOWN_MS);
  });

  it("marks every model of a provider as key_invalid after an auth error, until reset", () => {
    tracker.recordError("groq", GROQ_70B, new ProviderError("auth", "401"));
    expect(tracker.status("groq", GROQ_8B).state).toBe("key_invalid");
    tracker.resetAuth("groq");
    expect(tracker.status("groq", GROQ_8B).state).toBe("ready");
  });

  it("ignores errors that say nothing about quota", () => {
    tracker.recordError("groq", GROQ_70B, new ProviderError("bad_request", "400"));
    tracker.recordError("groq", GROQ_70B, new ProviderError("context_length", "400"));
    expect(tracker.status("groq", GROQ_70B).state).toBe("ready");
  });

  it("cools down when headers say nothing is left", () => {
    tracker.recordRateLimitInfo("groq", GROQ_70B, { remainingRequests: 0, requestsResetAt: START + 45_000 });
    expect(tracker.status("groq", GROQ_70B).availableAt).toBe(START + 45_000);
  });

  it("does not cool down while headers say there is room", () => {
    tracker.recordRateLimitInfo("groq", GROQ_70B, { remainingRequests: 5, requestsResetAt: START + 45_000 });
    expect(tracker.status("groq", GROQ_70B).state).toBe("ready");
  });

  it("keeps the longer of two cooldowns", () => {
    tracker.recordError("groq", GROQ_70B, new ProviderError("rate_limit", "429", { retryAfterMs: 120_000 }));
    tracker.recordError("groq", GROQ_70B, new ProviderError("server", "500"));
    expect(tracker.status("groq", GROQ_70B).availableAt).toBe(START + 120_000);
  });

  it("lets the user clear a cooldown", () => {
    tracker.recordError("groq", GROQ_70B, new ProviderError("rate_limit", "429", { retryAfterMs: 120_000 }));
    tracker.clearCooldown("groq", GROQ_70B);
    expect(tracker.status("groq", GROQ_70B).state).toBe("ready");
  });
});

describe("saving", () => {
  it("restores the same picture from saved state", () => {
    for (let i = 0; i < 30; i++) tracker.recordSuccess("groq", GROQ_70B, usage(1));
    tracker.recordError("gemini", "gemini-3.5-flash-lite", new ProviderError("rate_limit", "429", { retryAfterMs: 5_000 }));

    const saved = JSON.parse(JSON.stringify(tracker.getState()));
    const restored = new QuotaTracker({ state: saved, now: () => clock });
    expect(restored.status("groq", GROQ_70B)).toEqual(tracker.status("groq", GROQ_70B));
    expect(restored.status("gemini", "gemini-3.5-flash-lite").state).toBe("cooling_down");
  });

  it("does not share state with the object it was given", () => {
    const saved = tracker.getState();
    tracker.recordSuccess("groq", GROQ_70B, usage(1));
    expect(saved.events).toEqual({});
  });
});
