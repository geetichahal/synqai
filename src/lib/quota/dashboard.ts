/**
 * Numbers for the quota dashboard, worked out from the tracker's saved state.
 *
 * Kept free of React so it can be tested with a fixed clock.
 */
import type { ProviderConfig, ProviderId, QuotaLimits } from "../providers/types";
import { DAY, MINUTE, QuotaTracker, type ModelStatus, type TrackerState, type UsageEvent } from "./tracker";

export const HOUR = 60 * MINUTE;

// ---------- Activity log ----------

/** One line of "what happened": a model answered, or failed and the chat moved on. */
export interface ActivityEntry {
  t: number;
  provider: ProviderId;
  model: string;
  outcome: "answered" | "switched";
  /** Why it switched away ("Rate limited by provider"). */
  reason?: string;
  tokens?: number;
  costUsd?: number;
}

export const MAX_ACTIVITY = 200;

/** Adds an entry, keeping only the newest MAX_ACTIVITY. */
export function addActivity(log: ActivityEntry[], entry: ActivityEntry, max = MAX_ACTIVITY): ActivityEntry[] {
  const next = [...log, entry];
  return next.length > max ? next.slice(next.length - max) : next;
}

export function switchesSince(log: ActivityEntry[], since: number): number {
  return log.filter((e) => e.outcome === "switched" && e.t > since).length;
}

// ---------- Per-allowance cards ----------

export interface Meter {
  label: string;
  used: number;
  limit: number;
  /** When the oldest counted use leaves the window, freeing some room. */
  freesAt?: number;
}

export interface BucketView {
  key: string;
  provider: ProviderId;
  /** Models sharing this allowance. */
  models: string[];
  /** True when one allowance covers every model of the provider. */
  shared: boolean;
  status: ModelStatus;
  meters: Meter[];
}

/**
 * One card per free allowance the student can use (they have a key for it).
 * Provider-wide limits become a single card; per-model limits one card each.
 * `skip` holds "provider/model" ids that are switched off or not on their key.
 */
export function buildBuckets(
  catalog: ProviderConfig[],
  keys: Partial<Record<ProviderId, string>>,
  state: TrackerState,
  now: number,
  skip: Set<string> = new Set(),
): BucketView[] {
  const tracker = new QuotaTracker({ state, now: () => now, catalog });
  const views: BucketView[] = [];
  for (const p of catalog) {
    if (p.lane !== "free" || !keys[p.id]) continue;
    const models = p.models.filter((m) => !skip.has(`${p.id}/${m.id}`)).map((m) => m.id);
    if (models.length === 0) continue;
    const groups = p.limitScope === "provider" ? [models] : models.map((m) => [m]);
    for (const group of groups) {
      const status = tracker.status(p.id, group[0]);
      views.push({
        key: status.bucket,
        provider: p.id,
        models: group,
        shared: p.limitScope === "provider",
        status,
        meters: meters(status.limits, state.events[status.bucket] ?? [], now),
      });
    }
  }
  return views;
}

function meters(limits: QuotaLimits, all: UsageEvent[], now: number): Meter[] {
  const day = all.filter((e) => e.t > now - DAY);
  const minute = day.filter((e) => e.t > now - MINUTE);
  const tokens = (list: UsageEvent[]) => list.reduce((n, e) => n + e.tokens, 0);
  const out: Meter[] = [];
  const add = (label: string, limit: number | undefined, used: number, window: UsageEvent[], windowMs: number) => {
    if (limit === undefined) return;
    out.push({ label, used, limit, freesAt: window.length > 0 ? window[0].t + windowMs : undefined });
  };
  add("Requests per minute", limits.requestsPerMinute, minute.length, minute, MINUTE);
  add("Requests today", limits.requestsPerDay, day.length, day, DAY);
  add("Tokens per minute", limits.tokensPerMinute, tokens(minute), minute, MINUTE);
  add("Tokens today", limits.tokensPerDay, tokens(day), day, DAY);
  return out;
}

// ---------- Headline numbers ----------

export interface Summary {
  /** Free models that could answer right now. */
  modelsReady: number;
  modelsTotal: number;
  /** Requests still allowed by daily limits, over usable allowances with a known daily limit. */
  requestsLeftToday: number;
  /** Some usable allowance has no known daily request limit, so the real number is higher. */
  requestsLeftIsLowerBound: boolean;
}

export function summarize(buckets: BucketView[]): Summary {
  let modelsReady = 0;
  let modelsTotal = 0;
  let requestsLeftToday = 0;
  let requestsLeftIsLowerBound = false;
  for (const b of buckets) {
    modelsTotal += b.models.length;
    const usable = b.status.state === "ready" || b.status.state === "low";
    if (usable) modelsReady += b.models.length;
    if (b.status.state === "key_invalid") continue;
    const rpd = b.status.limits.requestsPerDay;
    if (rpd === undefined) requestsLeftIsLowerBound = true;
    else requestsLeftToday += Math.max(0, rpd - b.status.used.requestsDay);
  }
  return { modelsReady, modelsTotal, requestsLeftToday, requestsLeftIsLowerBound };
}

// ---------- 24-hour chart ----------

export interface HourSlot {
  /** Start of the hour (local clock hours, so the axis reads 9:00, 10:00...). */
  start: number;
  requests: Partial<Record<ProviderId, number>>;
  total: number;
}

/** Start of the clock hour containing t, in the browser's time zone. */
export function hourStart(t: number): number {
  const d = new Date(t);
  d.setMinutes(0, 0, 0);
  return d.getTime();
}

/**
 * Answered requests per hour for the last `hours` clock hours (the current
 * one last), split by provider. Events older than 24 h are already dropped
 * by the tracker.
 */
export function hourlyUsage(state: TrackerState, now: number, hours = 24): HourSlot[] {
  const last = hourStart(now);
  const slots: HourSlot[] = Array.from({ length: hours }, (_, i) => ({
    start: last - (hours - 1 - i) * HOUR,
    requests: {},
    total: 0,
  }));
  const first = slots[0].start;
  for (const [bucket, events] of Object.entries(state.events)) {
    const provider = bucket.split("/")[0] as ProviderId;
    for (const e of events) {
      if (e.t < first || e.t > now) continue;
      const slot = slots[Math.min(hours - 1, Math.floor((e.t - first) / HOUR))];
      slot.requests[provider] = (slot.requests[provider] ?? 0) + 1;
      slot.total += 1;
    }
  }
  return slots;
}

/** A clean, even top for the y axis at or above max: 1, 2, 4, 6, 8, 10, 20, 30... */
export function niceMax(max: number): number {
  if (max <= 1) return 1;
  const pow = 10 ** Math.floor(Math.log10(max));
  for (const step of [1, 2, 4, 6, 8, 10]) if (step * pow >= max) return step * pow;
  return 10 * pow;
}
