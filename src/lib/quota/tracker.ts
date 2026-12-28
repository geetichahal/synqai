/**
 * Quota tracker: knows how much of each free allowance is used, and whether
 * a model can take the next request.
 *
 * It learns from three sources:
 *  1. our own counting of requests and tokens (rolling 1-minute and 24-hour windows)
 *  2. rate-limit headers the provider sends (e.g. "0 requests remaining, resets in 30s")
 *  3. errors: a 429 is the final word, so the bucket cools down
 *
 * Counting only PREDICTS. If every model is predicted to be out, the router
 * may still try one, because the configured limits are estimates.
 *
 * Limitation: daily windows are rolling 24 hours. Some providers reset at a
 * fixed time (e.g. midnight Pacific), so a prediction can be cautious.
 */
import { getProvider } from "../providers/catalog";
import type { ProviderError } from "../providers/errors";
import type { ProviderConfig, ProviderId, QuotaLimits, RateLimitInfo, Usage } from "../providers/types";

export const MINUTE = 60_000;
export const DAY = 24 * 60 * MINUTE;
/** Wait after a server or network error before trying that bucket again. */
export const SERVER_COOLDOWN_MS = 30_000;
/** First wait after a 429 that didn't say how long; doubles each time, up to the max. */
export const BASE_BACKOFF_MS = MINUTE;
export const MAX_BACKOFF_MS = 60 * MINUTE;
/** From this share of any limit, a bucket counts as "low". */
export const LOW_THRESHOLD = 0.8;

export interface UsageEvent {
  t: number;
  tokens: number;
}

export interface Cooldown {
  until: number;
  reason: string;
  /** A short rest after a server or network error, not a limit the provider set. */
  soft?: boolean;
}

/** Plain JSON, so it can be saved in the browser and restored. */
export interface TrackerState {
  events: Record<string, UsageEvent[]>;
  cooldowns: Record<string, Cooldown>;
  /** Consecutive 429s without a stated wait, per bucket (for backoff). */
  strikes: Record<string, number>;
  authFailed: Partial<Record<ProviderId, string>>;
}

export type Availability =
  | "ready"
  | "low" // usable, but 80%+ of some limit is used
  | "predicted_out" // our counting says the next request would go over
  | "cooling_down" // the provider told us to wait (429, headers) or it is failing
  | "too_large" // this request alone is bigger than a per-minute/day token limit
  | "key_invalid";

export interface Used {
  requestsMinute: number;
  requestsDay: number;
  tokensMinute: number;
  tokensDay: number;
}

export interface ModelStatus {
  state: Availability;
  /** When it should be usable again (for predicted_out and cooling_down). */
  availableAt?: number;
  reason?: string;
  /** cooling_down only after a server or network error: worth trying when nothing else works. */
  softCooldown?: boolean;
  bucket: string;
  limits: QuotaLimits;
  used: Used;
  /** Highest share of any limit in use, 0..1. For the dashboard bars. */
  fractionUsed: number;
}

export function emptyState(): TrackerState {
  return { events: {}, cooldowns: {}, strikes: {}, authFailed: {} };
}

export class QuotaTracker {
  private state: TrackerState;
  private readonly now: () => number;
  private readonly catalog: ProviderConfig[] | undefined;

  constructor(opts: { state?: TrackerState; now?: () => number; catalog?: ProviderConfig[] } = {}) {
    this.state = opts.state ? structuredClone(opts.state) : emptyState();
    this.now = opts.now ?? Date.now;
    this.catalog = opts.catalog;
  }

  getState(): TrackerState {
    return structuredClone(this.state);
  }

  /** Which allowance a request counts against, and its limits. */
  bucketFor(providerId: ProviderId, modelId: string): { key: string; limits: QuotaLimits } {
    const provider = getProvider(providerId, this.catalog);
    if (provider.limitScope === "provider") return { key: providerId, limits: provider.limits ?? {} };
    const model = provider.models.find((m) => m.id === modelId);
    return { key: `${providerId}/${modelId}`, limits: model?.limits ?? {} };
  }

  /** After a successful reply. */
  recordSuccess(providerId: ProviderId, modelId: string, usage: Usage): void {
    const { key } = this.bucketFor(providerId, modelId);
    const now = this.now();
    const list = (this.state.events[key] ??= []);
    list.push({ t: now, tokens: usage.inputTokens + usage.outputTokens });
    this.state.events[key] = list.filter((e) => e.t > now - DAY);
    delete this.state.strikes[key];
  }

  /** From response headers: "0 remaining" means wait until the stated reset. */
  recordRateLimitInfo(providerId: ProviderId, modelId: string, info: RateLimitInfo): void {
    const { key } = this.bucketFor(providerId, modelId);
    if (info.remainingRequests === 0 && info.requestsResetAt) {
      this.cool(key, info.requestsResetAt, "Request limit reached (reported by provider)");
    }
    if (info.remainingTokens === 0 && info.tokensResetAt) {
      this.cool(key, info.tokensResetAt, "Token limit reached (reported by provider)");
    }
  }

  recordError(providerId: ProviderId, modelId: string, err: ProviderError): void {
    const { key } = this.bucketFor(providerId, modelId);
    const now = this.now();
    switch (err.kind) {
      case "rate_limit": {
        let wait = err.retryAfterMs;
        if (wait === undefined) {
          const strikes = (this.state.strikes[key] ?? 0) + 1;
          this.state.strikes[key] = strikes;
          wait = Math.min(BASE_BACKOFF_MS * 2 ** (strikes - 1), MAX_BACKOFF_MS);
        }
        this.cool(key, now + wait, "Rate limited by provider");
        break;
      }
      case "server":
      case "network":
        this.cool(key, now + SERVER_COOLDOWN_MS, err.kind === "server" ? "Provider error" : "Network error", true);
        break;
      case "auth":
        this.state.authFailed[providerId] = err.message;
        break;
      // context_length and bad_request say nothing about quota.
    }
  }

  /** Call when the user saves a new key for this provider. */
  resetAuth(providerId: ProviderId): void {
    delete this.state.authFailed[providerId];
  }

  /** "Try again now" from the dashboard. */
  clearCooldown(providerId: ProviderId, modelId: string): void {
    const { key } = this.bucketFor(providerId, modelId);
    delete this.state.cooldowns[key];
    delete this.state.strikes[key];
  }

  /**
   * Can this model take a request of about `estimatedTokens` (input + expected output)?
   */
  status(providerId: ProviderId, modelId: string, estimatedTokens = 0): ModelStatus {
    const { key, limits } = this.bucketFor(providerId, modelId);
    const now = this.now();
    const events = (this.state.events[key] ?? []).filter((e) => e.t > now - DAY);
    const lastMinute = events.filter((e) => e.t > now - MINUTE);
    const sum = (list: UsageEvent[]) => list.reduce((n, e) => n + e.tokens, 0);
    const used: Used = {
      requestsMinute: lastMinute.length,
      requestsDay: events.length,
      tokensMinute: sum(lastMinute),
      tokensDay: sum(events),
    };
    const fractionUsed = Math.min(
      1,
      Math.max(
        0,
        share(used.requestsMinute, limits.requestsPerMinute),
        share(used.requestsDay, limits.requestsPerDay),
        share(used.tokensMinute, limits.tokensPerMinute),
        share(used.tokensDay, limits.tokensPerDay),
      ),
    );
    const base = { bucket: key, limits, used, fractionUsed };

    const authError = this.state.authFailed[providerId];
    if (authError) return { ...base, state: "key_invalid", reason: "The API key was rejected" };

    const cooldown = this.state.cooldowns[key];
    if (cooldown && cooldown.until > now) {
      return { ...base, state: "cooling_down", availableAt: cooldown.until, reason: cooldown.reason, ...(cooldown.soft ? { softCooldown: true } : {}) };
    }

    const tooBig =
      (limits.tokensPerMinute !== undefined && estimatedTokens > limits.tokensPerMinute) ||
      (limits.tokensPerDay !== undefined && estimatedTokens > limits.tokensPerDay);
    if (tooBig) return { ...base, state: "too_large", reason: "Request is bigger than this model's token limit" };

    // For each limit the next request would break, find when it fits again.
    const waits: number[] = [];
    const check = (limit: number | undefined, window: UsageEvent[], windowMs: number, weight: (e: UsageEvent) => number, need: number) => {
      if (limit === undefined) return;
      const at = whenFits(window, windowMs, limit, need, weight);
      if (at !== undefined) waits.push(at);
    };
    const one = () => 1;
    const tokens = (e: UsageEvent) => e.tokens;
    check(limits.requestsPerMinute, lastMinute, MINUTE, one, 1);
    check(limits.requestsPerDay, events, DAY, one, 1);
    check(limits.tokensPerMinute, lastMinute, MINUTE, tokens, estimatedTokens);
    check(limits.tokensPerDay, events, DAY, tokens, estimatedTokens);
    if (waits.length > 0) {
      return { ...base, state: "predicted_out", availableAt: Math.max(...waits), reason: "Free allowance used up for now" };
    }

    return { ...base, state: fractionUsed >= LOW_THRESHOLD ? "low" : "ready" };
  }

  private cool(key: string, until: number, reason: string, soft = false): void {
    const existing = this.state.cooldowns[key];
    const next: Cooldown = soft ? { until, reason, soft } : { until, reason };
    if (!existing || existing.until <= this.now()) this.state.cooldowns[key] = next;
    else if (!!existing.soft === soft) {
      if (existing.until < until) this.state.cooldowns[key] = next;
    } else if (!soft) this.state.cooldowns[key] = next; // a provider-set limit replaces a short rest
    // and a short rest never replaces a provider-set limit
  }

}

function share(used: number, limit: number | undefined): number {
  return limit ? used / limit : 0;
}

/**
 * If adding `need` to the window would go over `limit`, returns the time when
 * enough old events will have left the window for it to fit; else undefined.
 * `window` is sorted oldest first.
 */
function whenFits(
  window: UsageEvent[],
  windowMs: number,
  limit: number,
  need: number,
  weight: (e: UsageEvent) => number,
): number | undefined {
  let total = window.reduce((n, e) => n + weight(e), 0);
  if (total + need <= limit) return undefined;
  for (const e of window) {
    total -= weight(e);
    if (total + need <= limit) return e.t + windowMs;
  }
  return undefined; // can't fit even in an empty window; handled as too_large
}
