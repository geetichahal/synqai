import { describe, expect, it } from "vitest";
import { classifyHttpError, networkError, parseRetryAfter, ProviderError } from "./errors";

const NOW = Date.parse("2026-12-12T10:00:00Z");
const noHeaders = new Headers();

describe("parseRetryAfter", () => {
  it("reads seconds", () => {
    expect(parseRetryAfter("30", NOW)).toBe(30_000);
    expect(parseRetryAfter("1.5", NOW)).toBe(1_500);
  });

  it("reads an HTTP date", () => {
    expect(parseRetryAfter("Sat, 12 Dec 2026 10:01:00 GMT", NOW)).toBe(60_000);
  });

  it("never returns a negative wait for a past date", () => {
    expect(parseRetryAfter("Sat, 12 Dec 2026 09:00:00 GMT", NOW)).toBe(0);
  });

  it("ignores missing or garbage values", () => {
    expect(parseRetryAfter(null, NOW)).toBeUndefined();
    expect(parseRetryAfter("soon", NOW)).toBeUndefined();
  });
});

describe("classifyHttpError", () => {
  it("429 is a rate limit, with the wait time", () => {
    const err = classifyHttpError(429, "slow down", new Headers({ "retry-after": "20" }), NOW);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err.kind).toBe("rate_limit");
    expect(err.retryAfterMs).toBe(20_000);
    expect(err.status).toBe(429);
  });

  it("reads Gemini's retryDelay from the body when there is no header", () => {
    const body = '{"error":{"code":429,"details":[{"@type":"type.googleapis.com/google.rpc.RetryInfo","retryDelay": "23s"}]}}';
    expect(classifyHttpError(429, body, noHeaders, NOW).retryAfterMs).toBe(23_000);
  });

  it("401 and 403 are auth errors", () => {
    expect(classifyHttpError(401, "", noHeaders).kind).toBe("auth");
    expect(classifyHttpError(403, "", noHeaders).kind).toBe("auth");
  });

  it("Gemini's 400 API_KEY_INVALID is an auth error", () => {
    const body = '{"error":{"code":400,"message":"API key not valid.","status":"INVALID_ARGUMENT","reason":"API_KEY_INVALID"}}';
    expect(classifyHttpError(400, body, noHeaders).kind).toBe("auth");
  });

  it("detects context-length errors from different providers", () => {
    const bodies = [
      "This model's maximum context length is 8192 tokens",
      "prompt is too long: 210000 tokens > 200000 maximum",
      "Please reduce the length of the messages",
      "The input token count (1250000) exceeds the maximum number of tokens allowed (1048576).",
    ];
    for (const body of bodies) {
      expect(classifyHttpError(400, body, noHeaders).kind).toBe("context_length");
    }
    expect(classifyHttpError(413, "", noHeaders).kind).toBe("context_length");
  });

  it("5xx (including Anthropic's 529 overloaded) is a server error", () => {
    expect(classifyHttpError(500, "", noHeaders).kind).toBe("server");
    expect(classifyHttpError(503, "", noHeaders).kind).toBe("server");
    expect(classifyHttpError(529, "overloaded", noHeaders).kind).toBe("server");
  });

  it("other 4xx is a bad request", () => {
    expect(classifyHttpError(400, "unknown field", noHeaders).kind).toBe("bad_request");
    expect(classifyHttpError(404, "model not found", noHeaders).kind).toBe("bad_request");
  });

  it("keeps the message short even for huge bodies", () => {
    const err = classifyHttpError(500, "x".repeat(10_000), noHeaders);
    expect(err.message.length).toBeLessThan(400);
  });
});

describe("networkError", () => {
  it("wraps fetch failures", () => {
    const err = networkError(new TypeError("fetch failed"));
    expect(err.kind).toBe("network");
    expect(err.message).toContain("fetch failed");
  });
});
