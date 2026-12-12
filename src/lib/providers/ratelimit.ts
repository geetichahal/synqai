/**
 * Reads rate-limit hints from response headers.
 *
 * These are hints, not the full picture: providers differ in what they send
 * (Groq's "remaining-requests" is per day, OpenAI's is per minute, Gemini
 * sends none). The quota tracker combines them with its own counting.
 */
import type { RateLimitInfo } from "./types";

/** Parses durations like "1s", "20ms", "6m0s", "2m59.56s", "1h2m". Plain numbers are seconds. */
export function parseDuration(value: string | null): number | undefined {
  if (!value) return undefined;
  const v = value.trim();
  if (/^\d+(\.\d+)?$/.test(v)) return Math.round(Number(v) * 1000);
  if (!/^(\d+(\.\d+)?(ms|h|m|s))+$/.test(v)) return undefined;
  const unitMs: Record<string, number> = { ms: 1, s: 1000, m: 60_000, h: 3_600_000 };
  let total = 0;
  for (const [, n, , unit] of v.matchAll(/(\d+(\.\d+)?)(ms|h|m|s)/g)) total += Number(n) * unitMs[unit];
  return Math.round(total);
}

function num(value: string | null): number | undefined {
  if (value === null || value.trim() === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

function compact(info: RateLimitInfo): RateLimitInfo | undefined {
  const defined = Object.entries(info).filter(([, v]) => v !== undefined);
  return defined.length > 0 ? (Object.fromEntries(defined) as RateLimitInfo) : undefined;
}

/** OpenAI-style headers, also used by Groq, Cerebras, GitHub Models and others. */
export function readOpenAIRateLimit(headers: Headers, now = Date.now()): RateLimitInfo | undefined {
  const resetReq = parseDuration(headers.get("x-ratelimit-reset-requests"));
  const resetTok = parseDuration(headers.get("x-ratelimit-reset-tokens"));
  return compact({
    remainingRequests: num(headers.get("x-ratelimit-remaining-requests")),
    remainingTokens: num(headers.get("x-ratelimit-remaining-tokens")),
    requestsResetAt: resetReq === undefined ? undefined : now + resetReq,
    tokensResetAt: resetTok === undefined ? undefined : now + resetTok,
  });
}

/** Anthropic sends absolute reset times (RFC 3339) instead of durations. */
export function readAnthropicRateLimit(headers: Headers): RateLimitInfo | undefined {
  const time = (h: string) => {
    const t = Date.parse(headers.get(h) ?? "");
    return Number.isNaN(t) ? undefined : t;
  };
  return compact({
    remainingRequests: num(headers.get("anthropic-ratelimit-requests-remaining")),
    remainingTokens: num(headers.get("anthropic-ratelimit-tokens-remaining")),
    requestsResetAt: time("anthropic-ratelimit-requests-reset"),
    tokensResetAt: time("anthropic-ratelimit-tokens-reset"),
  });
}
