/**
 * The router: sends one chat turn to the best available model, and moves on
 * to the next one when a model fails.
 *
 * Order of preference:
 *   1. free models that are ready (or low)          — in the user's order
 *   2. free models our counting says are used up    — limits are estimates, so try anyway
 *   3. paid models, if enabled, under the monthly cap, after the user says yes
 *
 * Models that are cooling down, have a rejected key, or can't fit the request
 * are skipped. In "locked" mode only the chosen model is used, and its errors
 * are passed to the caller instead of switching.
 */
import { CATALOG } from "../providers/catalog";
import { ProviderError, type ProviderErrorKind } from "../providers/errors";
import { createAdapter as defaultCreateAdapter } from "../providers/index";
import { isAbortError } from "../providers/sse";
import type { ChatMessage, Lane, ProviderAdapter, ProviderConfig, ProviderId, Usage } from "../providers/types";
import type { Availability, QuotaTracker } from "../quota/tracker";
import { costUsd, type SpendTracker } from "./cost";
import { estimateMessages, estimateTokens, maxMessageTokens, maxTokens } from "./tokens";
import { trimToFit } from "./trim";

export interface ModelRef {
  provider: ProviderId;
  model: string;
}

export type RouteMode = { type: "auto" } | ({ type: "locked" } & ModelRef);

export interface PaidSettings {
  enabled: boolean;
  monthlyCapUsd: number;
  /** "ask" before each paid reply, or "auto" (still under the cap). */
  approval: "ask" | "auto";
  /** Share of the cap at which to warn (budget alerts), e.g. 0.8. */
  warnAt?: number;
}

export interface RouteOptions {
  keys: Partial<Record<ProviderId, string>>;
  mode?: RouteMode;
  /** The user's preferred order; defaults to catalog order. */
  order?: ModelRef[];
  /** Models the user switched off, as "provider/model". */
  disabled?: string[];
  paid?: PaidSettings;
  maxOutputTokens?: number;
  signal?: AbortSignal;
  /**
   * Tell the model which model it is (and that SynqAI picked it), so "which
   * model are you?" gets a straight answer. The chat turns this on; background
   * jobs (memory summaries, the prompt improver) leave it off.
   */
  identify?: boolean;
}

/**
 * Adds one line naming the model to the system message, so each attempt,
 * including one after a switch, knows exactly who is answering.
 */
export function withModelIdentity(messages: ChatMessage[], providerName: string, modelLabel: string): ChatMessage[] {
  const note =
    // Measured on Gemini Flash-Lite: "say that ... before anything else" made it introduce itself in
    // every reply (5/5); this wording: 0/5 unasked, and still names itself when asked (2/2).
    `For your information: this reply is being written by ${modelLabel}, from ${providerName}, chosen by SynqAI's router. ` +
    `Don't mention this unless the user asks which model or AI you are; if they do, name ${modelLabel} plainly in one sentence. ` +
    `SynqAI can switch to a different model on later messages when a free quota runs out, so earlier replies in this chat may have come from other models.`;
  const first = messages[0];
  if (first?.role === "system") return [{ ...first, content: `${first.content}\n\n${note}` }, ...messages.slice(1)];
  return [{ role: "system", content: note }, ...messages];
}

export interface PaidOffer extends ModelRef {
  /** Likely cost of this reply. */
  estimatedUsd: number;
  /** Most it can cost (if it writes the maximum reply length). */
  maxUsd: number;
  remainingUsd: number;
}

export interface RouterDeps {
  tracker: QuotaTracker;
  spend: SpendTracker;
  catalog?: ProviderConfig[];
  createAdapter?: (id: ProviderId) => ProviderAdapter;
  /** Asks the user whether to use a paid model for this reply. */
  confirmPaid?: (offer: PaidOffer) => Promise<boolean>;
  /** Waits before the retry pass (replaced in tests). */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

/** How long to wait before giving free models that hit a server or network error one more try. */
export const RETRY_DELAY_MS = 1200;

function sleepFor(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
      },
      { once: true },
    );
  });
}

export type RouterEvent =
  | { type: "attempt"; provider: ProviderId; model: string; lane: Lane; droppedMessages: number }
  | { type: "text"; text: string }
  /** The attempt failed and the router is moving on. If discardText, clear the partial reply. */
  | { type: "fallback"; provider: ProviderId; model: string; reason: string; kind: ProviderErrorKind; discardText: boolean }
  | {
      type: "done";
      provider: ProviderId;
      model: string;
      usage: Usage;
      /** True when the provider sent no token counts and we estimated them. */
      usageEstimated: boolean;
      costUsd: number;
    };

export type NoModelReason = "no_keys" | "all_busy" | "cap_reached" | "paid_declined" | "all_failed";

export class NoModelAvailableError extends Error {
  constructor(
    readonly reason: NoModelReason,
    message: string,
    readonly retryAt?: number,
    readonly lastError?: ProviderError,
  ) {
    super(message);
    this.name = "NoModelAvailableError";
  }
}

export const DEFAULT_MAX_OUTPUT_TOKENS = 2048;
/** Reply length assumed for the "likely cost" shown to the user. */
const TYPICAL_OUTPUT_TOKENS = 500;
const USABLE: Availability[] = ["ready", "low"];

interface Planned extends ModelRef {
  lane: Lane;
  messages: ChatMessage[];
  dropped: number;
  inputEstimate: number;
  maxOutput: number;
}

export function defaultOrder(catalog: ProviderConfig[] = CATALOG): ModelRef[] {
  return catalog.flatMap((p) => p.models.map((m) => ({ provider: p.id, model: m.id })));
}

export async function* route(messages: ChatMessage[], options: RouteOptions, deps: RouterDeps): AsyncGenerator<RouterEvent> {
  const catalog = deps.catalog ?? CATALOG;
  const createAdapter = deps.createAdapter ?? ((id: ProviderId) => defaultCreateAdapter(id));
  const { tracker, spend } = deps;
  const mode = options.mode ?? { type: "auto" };
  const maxOutputTokens = options.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS;
  const paid = options.paid ?? { enabled: false, monthlyCapUsd: 0, approval: "ask" as const };
  const disabled = new Set(options.disabled ?? []);

  // ---- 1. Build the plan ----
  const refs = mode.type === "locked" ? [{ provider: mode.provider, model: mode.model }] : (options.order ?? defaultOrder(catalog));
  const ready: Planned[] = [];
  const maybe: Planned[] = [];
  // Resting only because of a recent server or network error: better than giving up.
  const lastResort: Planned[] = [];
  const paidPlan: Planned[] = [];
  let retryAt: number | undefined;
  let anyKey = false;

  for (const ref of refs) {
    const provider = catalog.find((p) => p.id === ref.provider);
    const model = provider?.models.find((m) => m.id === ref.model);
    if (!provider || !model || !options.keys[ref.provider]) continue;
    if (provider.lane === "paid" && !paid.enabled && mode.type === "auto") continue;
    anyKey = true;
    if (disabled.has(`${ref.provider}/${ref.model}`) && mode.type === "auto") continue;

    const maxOutput = Math.min(maxOutputTokens, Math.floor(model.contextWindow / 2));
    const base = options.identify ? withModelIdentity(messages, provider.name, model.label) : messages;
    const trimmed = trimToFit(base, model.contextWindow - maxOutput);
    if (!trimmed) continue;
    const inputEstimate = estimateMessages(trimmed.messages);
    const status = tracker.status(ref.provider, ref.model, inputEstimate + maxOutput);
    const planned: Planned = { ...ref, lane: provider.lane, messages: trimmed.messages, dropped: trimmed.dropped, inputEstimate, maxOutput };

    if (status.state === "cooling_down" || status.state === "predicted_out") {
      if (status.availableAt && (retryAt === undefined || status.availableAt < retryAt)) retryAt = status.availableAt;
    }
    if (USABLE.includes(status.state)) (provider.lane === "paid" ? paidPlan : ready).push(planned);
    else if (status.state === "predicted_out") (provider.lane === "paid" ? paidPlan : maybe).push(planned);
    else if (status.state === "cooling_down" && status.softCooldown && provider.lane === "free") lastResort.push(planned);
  }

  if (!anyKey) {
    throw new NoModelAvailableError("no_keys", mode.type === "locked" ? "No key for the chosen model" : "Add at least one API key to start chatting");
  }

  // ---- 2. Try each model in turn ----
  let lastError: ProviderError | undefined;
  let capBlocked = false;
  let paidApproved = paid.approval === "auto";
  // A rejected key is rejected for every model of that provider: don't try its other models.
  const rejectedKeys = new Set<ProviderId>();

  // Free models that failed with a server or network error before writing anything,
  // tried once more if every model fails (one key, and the provider had a hiccup).
  const transient: Planned[] = [];
  // Free models first, then one retry of the free ones that hiccuped, then paid (so a retry is free).
  const stages: Planned[][] = [[...ready, ...maybe, ...lastResort], transient, paidPlan];

  for (let stage = 0; stage < stages.length; stage++) {
    if (stage === 1) {
      if (transient.length === 0) continue;
      await (deps.sleep ?? sleepFor)(RETRY_DELAY_MS, options.signal);
    }
    for (const p of [...stages[stage]]) {
      if (rejectedKeys.has(p.provider)) continue;
      let replyCostUsd: (u: Usage) => number = () => 0;

      if (p.lane === "paid") {
        const pricing = catalog.find((c) => c.id === p.provider)?.pricing?.[p.model];
        if (!pricing) continue;
        // Worst case: the most tokens the prompt can be (not the estimate) and the longest reply allowed.
        const maxUsd = costUsd(pricing, { inputTokens: maxMessageTokens(p.messages), outputTokens: p.maxOutput });
        const remainingUsd = paid.monthlyCapUsd - spend.spentThisMonth();
        // Worst case must fit under the cap, so the cap can never be exceeded.
        if (maxUsd > remainingUsd) {
          capBlocked = true;
          continue;
        }
        if (!paidApproved) {
          const estimatedUsd = costUsd(pricing, {
            inputTokens: p.inputEstimate,
            outputTokens: Math.min(TYPICAL_OUTPUT_TOKENS, p.maxOutput),
          });
          paidApproved = (await deps.confirmPaid?.({ provider: p.provider, model: p.model, estimatedUsd, maxUsd, remainingUsd })) ?? false;
          if (!paidApproved) {
            throw new NoModelAvailableError("paid_declined", "No free model could answer, and the paid model was declined", retryAt, lastError);
          }
        }
        replyCostUsd = (u) => costUsd(pricing, u);
      }

      yield { type: "attempt", provider: p.provider, model: p.model, lane: p.lane, droppedMessages: p.dropped };

      const adapter = createAdapter(p.provider);
      let text = "";
      let usage: Usage | undefined;
      try {
        for await (const event of adapter.stream(
          { model: p.model, messages: p.messages, maxOutputTokens: p.maxOutput, signal: options.signal },
          options.keys[p.provider]!,
        )) {
          if (event.type === "text") {
            text += event.text;
            yield event;
          } else if (event.type === "usage") {
            usage = event.usage;
          } else {
            tracker.recordRateLimitInfo(p.provider, p.model, event.info);
          }
        }
      } catch (e) {
        if (isAbortError(e)) {
          // The user pressed Stop. The provider still counted the request.
          tracker.recordSuccess(p.provider, p.model, { inputTokens: p.inputEstimate, outputTokens: estimateTokens(text) });
          throw e;
        }
        if (!(e instanceof ProviderError)) throw e;
        tracker.recordError(p.provider, p.model, e);
        if (e.kind === "auth") rejectedKeys.add(p.provider);
        lastError = e;
        if (mode.type === "locked") throw e;
        yield { type: "fallback", provider: p.provider, model: p.model, reason: describeError(e), kind: e.kind, discardText: text.length > 0 };
        if (stage === 0 && (e.kind === "server" || e.kind === "network") && text.length === 0 && p.lane === "free") transient.push(p);
        continue;
      }

      const usageEstimated = !usage;
      // Without counts from the provider, a paid reply is recorded at its upper bound, so spend is never under-counted.
      const finalUsage = usage ?? {
        inputTokens: p.lane === "paid" ? maxMessageTokens(p.messages) : p.inputEstimate,
        outputTokens: p.lane === "paid" ? Math.min(p.maxOutput, maxTokens(text)) : estimateTokens(text),
      };
      tracker.recordSuccess(p.provider, p.model, finalUsage);
      const cost = replyCostUsd(finalUsage);
      if (cost > 0) spend.add(cost);
      yield { type: "done", provider: p.provider, model: p.model, usage: finalUsage, usageEstimated, costUsd: cost };
      return;
    }
  }

  // ---- 3. Nothing worked ----
  if (lastError) {
    throw new NoModelAvailableError("all_failed", `Every available model failed. Last error: ${describeError(lastError)}`, retryAt, lastError);
  }
  if (capBlocked) {
    throw new NoModelAvailableError("cap_reached", "No free model could answer, and this month's spending cap is reached", retryAt);
  }
  throw new NoModelAvailableError("all_busy", "All models are resting for now", retryAt);
}

/** A short, friendly reason for a provider error ("Rate limit reached"). */
export function describeError(e: ProviderError): string {
  switch (e.kind) {
    case "rate_limit":
      return "Rate limit reached";
    case "auth":
      return "API key was rejected";
    case "context_length":
      return "Conversation too long for this model";
    case "server":
      return "Provider is having problems";
    case "network":
      return "Could not reach the provider";
    case "bad_request":
      return "The provider rejected the request";
  }
}
