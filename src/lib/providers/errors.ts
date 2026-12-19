/**
 * One error type for all providers.
 *
 * Each provider fails in its own format; adapters turn those failures into a
 * ProviderError with a `kind`, and the router reacts to the kind:
 *
 *   rate_limit      -> put the provider in cooldown, switch to the next one
 *   auth            -> the key is wrong or revoked: disable it, tell the user
 *   context_length  -> conversation too long for this model: trim or switch
 *   server/network  -> provider is having trouble: switch for now
 *   bad_request     -> our request is wrong: switching won't help, surface it
 */

export type ProviderErrorKind =
  | "rate_limit"
  | "auth"
  | "context_length"
  | "server"
  | "network"
  | "bad_request";

export class ProviderError extends Error {
  readonly kind: ProviderErrorKind;
  readonly status?: number;
  /** How long the provider asked us to wait, if it said. */
  readonly retryAfterMs?: number;

  constructor(
    kind: ProviderErrorKind,
    message: string,
    opts: { status?: number; retryAfterMs?: number } = {},
  ) {
    super(message);
    this.name = "ProviderError";
    this.kind = kind;
    this.status = opts.status;
    this.retryAfterMs = opts.retryAfterMs;
  }
}

/**
 * Reads a Retry-After header. Per HTTP it is either a number of seconds
 * ("30") or a date ("Wed, 21 Oct 2026 07:28:00 GMT").
 */
export function parseRetryAfter(value: string | null, now = Date.now()): number | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (/^\d+(\.\d+)?$/.test(trimmed)) return Math.round(Number(trimmed) * 1000);
  const date = Date.parse(trimmed);
  if (Number.isNaN(date)) return undefined;
  return Math.max(0, date - now);
}

/** Gemini puts the wait in the body instead: `"retryDelay": "23s"`. */
function parseRetryDelayInBody(body: string): number | undefined {
  const m = body.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/);
  return m ? Math.round(Number(m[1]) * 1000) : undefined;
}

const CONTEXT_PATTERNS = [
  /context length/i,
  /context window/i,
  /maximum context/i,
  /too many tokens/i,
  /prompt is too long/i,
  /input is too long/i,
  /reduce the length/i,
  // Gemini: "The input token count (N) exceeds the maximum number of tokens allowed (M)."
  /input token count .*exceeds the maximum/i,
];

// Gemini answers a bad key with 400 + "API_KEY_INVALID", not 401.
const AUTH_PATTERNS = [/api[ _-]?key/i, /unauthori[sz]ed/i, /invalid.*(key|token)/i];

/** Turns an HTTP error response into a ProviderError. */
export function classifyHttpError(
  status: number,
  body: string,
  headers: Headers,
  now = Date.now(),
): ProviderError {
  const retryAfterMs =
    parseRetryAfter(headers.get("retry-after"), now) ?? parseRetryDelayInBody(body);
  const message = `HTTP ${status}: ${body.slice(0, 300)}`;
  const opts = { status, retryAfterMs };

  if (status === 429) return new ProviderError("rate_limit", message, opts);
  if (status === 401 || status === 403) return new ProviderError("auth", message, opts);
  if (status === 413 || CONTEXT_PATTERNS.some((p) => p.test(body))) {
    return new ProviderError("context_length", message, opts);
  }
  if (status === 400 && AUTH_PATTERNS.some((p) => p.test(body))) {
    return new ProviderError("auth", message, opts);
  }
  if (status >= 500) return new ProviderError("server", message, opts);
  return new ProviderError("bad_request", message, opts);
}

/** For fetch() failures that never got a response (offline, DNS, CORS...). */
export function networkError(cause: unknown): ProviderError {
  const detail = cause instanceof Error ? cause.message : String(cause);
  return new ProviderError("network", `Network error: ${detail}`);
}
