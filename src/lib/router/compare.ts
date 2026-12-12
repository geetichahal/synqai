/**
 * Compare mode: send the same conversation to 2 or 3 models at once and
 * stream every answer side by side.
 *
 * Each model runs through the normal router, locked to that model, so quota
 * counting, trimming and error handling are the same as a normal reply. One
 * model failing doesn't stop the others.
 *
 * Only free models can be compared. The spending cap is checked before each
 * paid request, and several paid requests running at the same time could all
 * pass that check together and go over it.
 */
import { CATALOG } from "../providers/catalog";
import { ProviderError, type ProviderErrorKind } from "../providers/errors";
import type { ChatMessage, ProviderConfig, ProviderId } from "../providers/types";
import type { QuotaTracker } from "../quota/tracker";
import { describeError, NoModelAvailableError, route, type ModelRef, type RouteOptions, type RouterDeps, type RouterEvent } from "./router";

export const MIN_COMPARE = 2;
export const MAX_COMPARE = 3;

export type CompareEvent = { index: number } & (RouterEvent | { type: "error"; message: string; retryAt?: number; kind?: ProviderErrorKind });

const refKey = (r: ModelRef) => `${r.provider}/${r.model}`;

/** Free models in the student's order that have a key, aren't switched off, and can answer now. */
export function comparableModels(
  order: ModelRef[],
  keys: Partial<Record<ProviderId, string>>,
  tracker: QuotaTracker,
  disabled: Set<string> = new Set(),
  catalog: ProviderConfig[] = CATALOG,
): ModelRef[] {
  return order.filter((r) => {
    const provider = catalog.find((p) => p.id === r.provider);
    if (provider?.lane !== "free" || !keys[r.provider] || disabled.has(refKey(r))) return false;
    const state = tracker.status(r.provider, r.model).state;
    return state === "ready" || state === "low";
  });
}

/**
 * The models to compare: the student's saved picks that are still usable,
 * topped up from the usable list, at most MAX_COMPARE. Models that share one
 * allowance (like NVIDIA's) are fine to pick together.
 */
export function pickCompareModels(saved: ModelRef[] | undefined, usable: ModelRef[], count = MIN_COMPARE): ModelRef[] {
  const usableKeys = new Set(usable.map(refKey));
  const picks = (saved ?? []).filter((r) => usableKeys.has(refKey(r))).slice(0, MAX_COMPARE);
  for (const r of usable) {
    if (picks.length >= count) break;
    if (!picks.some((p) => refKey(p) === refKey(r))) picks.push(r);
  }
  return picks;
}

/** Turn a picked model on or off, keeping between MIN_COMPARE and MAX_COMPARE picks. */
export function togglePick(picks: ModelRef[], ref: ModelRef): ModelRef[] {
  const on = picks.some((p) => refKey(p) === refKey(ref));
  if (on) return picks.length > MIN_COMPARE ? picks.filter((p) => refKey(p) !== refKey(ref)) : picks;
  return picks.length < MAX_COMPARE ? [...picks, ref] : picks;
}

/**
 * Runs every model at once and yields their events as they arrive, each
 * tagged with the model's position. A model's failure becomes an "error"
 * event for that position only. Stop (the abort signal) ends them all.
 */
export async function* compare(
  messages: ChatMessage[],
  refs: ModelRef[],
  options: Omit<RouteOptions, "mode" | "order">,
  deps: RouterDeps,
): AsyncGenerator<CompareEvent> {
  const catalog = deps.catalog ?? CATALOG;
  if (refs.length < MIN_COMPARE || refs.length > MAX_COMPARE) {
    throw new Error(`Compare needs ${MIN_COMPARE} to ${MAX_COMPARE} models`);
  }
  for (const r of refs) {
    if (catalog.find((p) => p.id === r.provider)?.lane !== "free") throw new Error("Only free models can be compared");
  }

  // One queue that every model's stream writes into; we read it in arrival order.
  const queue: CompareEvent[] = [];
  let wake: (() => void) | null = null;
  let running = refs.length;
  let abort: unknown;
  const push = (e: CompareEvent) => {
    queue.push(e);
    wake?.();
  };

  refs.forEach((ref, index) => {
    void (async () => {
      try {
        // No paid lane here, so the paid confirmation is never asked.
        for await (const event of route(messages, { ...options, mode: { type: "locked", ...ref }, paid: undefined }, { ...deps, confirmPaid: undefined })) {
          push({ index, ...event });
        }
      } catch (e) {
        if (options.signal?.aborted) abort ??= e;
        else if (e instanceof NoModelAvailableError) push({ index, type: "error", message: e.message, retryAt: e.retryAt });
        else if (e instanceof ProviderError) push({ index, type: "error", message: describeError(e), kind: e.kind });
        else push({ index, type: "error", message: "Something went wrong with this model." });
      } finally {
        running -= 1;
        wake?.();
      }
    })();
  });

  while (running > 0 || queue.length > 0) {
    if (queue.length === 0) {
      await new Promise<void>((resolve) => (wake = resolve));
      wake = null;
      continue;
    }
    yield queue.shift()!;
  }
  if (abort) throw abort;
}
