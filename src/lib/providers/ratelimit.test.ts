import { describe, expect, it } from "vitest";
import { parseDuration, readAnthropicRateLimit, readOpenAIRateLimit } from "./ratelimit";

const NOW = Date.parse("2026-12-12T10:00:00Z");

describe("parseDuration", () => {
  it.each([
    ["1s", 1_000],
    ["20ms", 20],
    ["6m0s", 360_000],
    ["2m59.56s", 179_560],
    ["7.66s", 7_660],
    ["1h2m", 3_720_000],
    ["30", 30_000],
  ])("%s -> %d ms", (input, ms) => {
    expect(parseDuration(input)).toBe(ms);
  });

  it("rejects garbage", () => {
    expect(parseDuration(null)).toBeUndefined();
    expect(parseDuration("soon")).toBeUndefined();
    expect(parseDuration("5x")).toBeUndefined();
  });
});

describe("readOpenAIRateLimit", () => {
  it("reads Groq-style headers", () => {
    const headers = new Headers({
      "x-ratelimit-remaining-requests": "14370",
      "x-ratelimit-remaining-tokens": "5997",
      "x-ratelimit-reset-requests": "2m59.56s",
      "x-ratelimit-reset-tokens": "7.66s",
    });
    expect(readOpenAIRateLimit(headers, NOW)).toEqual({
      remainingRequests: 14370,
      remainingTokens: 5997,
      requestsResetAt: NOW + 179_560,
      tokensResetAt: NOW + 7_660,
    });
  });

  it("returns only what is present", () => {
    const headers = new Headers({ "x-ratelimit-remaining-requests": "3" });
    expect(readOpenAIRateLimit(headers, NOW)).toEqual({ remainingRequests: 3 });
  });

  it("returns undefined when the provider sends nothing", () => {
    expect(readOpenAIRateLimit(new Headers(), NOW)).toBeUndefined();
  });
});

describe("readAnthropicRateLimit", () => {
  it("reads absolute reset times", () => {
    const headers = new Headers({
      "anthropic-ratelimit-requests-remaining": "49",
      "anthropic-ratelimit-requests-reset": "2026-12-12T10:01:00Z",
      "anthropic-ratelimit-tokens-remaining": "39000",
      "anthropic-ratelimit-tokens-reset": "2026-12-12T10:00:30Z",
    });
    expect(readAnthropicRateLimit(headers)).toEqual({
      remainingRequests: 49,
      remainingTokens: 39000,
      requestsResetAt: NOW + 60_000,
      tokensResetAt: NOW + 30_000,
    });
  });
});
