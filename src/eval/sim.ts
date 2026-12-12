/**
 * A simulated world for the evaluation: a clock, and fake providers that
 * enforce their *own* free-tier limits (which can differ from what SynqAI
 * believes), answer with realistic token counts, and fail when told to.
 *
 * The real router, quota tracker, spend tracker and memory code run against
 * it unchanged, so the numbers describe the actual app, not a model of it.
 */
import { CATALOG } from "../lib/providers/catalog";
import { ProviderError } from "../lib/providers/errors";
import type { ChatMessage, ChatRequest, ProviderAdapter, ProviderConfig, ProviderId, QuotaLimits, StreamEvent } from "../lib/providers/types";

// ---------- Seeded randomness, so every run gives the same numbers ----------

export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    between: (lo: number, hi: number) => lo + (hi - lo) * next(),
    int: (lo: number, hi: number) => Math.floor(lo + (hi - lo + 1) * next()),
    pick: <T>(list: readonly T[]) => list[Math.floor(next() * list.length)],
    chance: (p: number) => next() < p,
  };
}
export type Rng = ReturnType<typeof rng>;

// ---------- Clock ----------

export class Clock {
  constructor(public t = Date.UTC(2026, 11, 1, 8)) {}
  now = () => this.t;
  advance(ms: number) {
    this.t += ms;
  }
}

// ---------- "True" token counts ----------

/**
 * How many tokens a real tokenizer might count for a text. SynqAI estimates
 * ~4 characters per token; real tokenizers vary by content. `charsPerToken`
 * and `perNonAscii` describe the tokenizer for one request.
 */
export function trueTokens(text: string, t: { charsPerToken: number; perNonAscii: number }): number {
  let ascii = 0;
  let other = 0;
  for (const ch of text) {
    if (ch.charCodeAt(0) < 128) ascii++;
    else other++;
  }
  return Math.ceil(ascii / t.charsPerToken + other * t.perNonAscii);
}

export const TOKENIZERS = {
  english: { charsPerToken: 4.2, perNonAscii: 1 },
  code: { charsPerToken: 3.1, perNonAscii: 1 },
  hex: { charsPerToken: 2.2, perNonAscii: 1 },
  hindi: { charsPerToken: 4, perNonAscii: 1.6 },
  emoji: { charsPerToken: 4, perNonAscii: 2.6 },
} as const;

// ---------- Fake providers with their own limits ----------

interface Use {
  t: number;
  tokens: number;
}

export interface SimRequestLog {
  t: number;
  provider: ProviderId;
  model: string;
  messages: ChatMessage[];
  outcome: "answered" | "rate_limited" | "failed";
}

export interface WorldOptions {
  clock: Clock;
  random: Rng;
  /** Real limits as a share of the catalog's (0.75 = providers are 25% stricter than SynqAI thinks). */
  truthFactor?: number;
  /** Chance that any request fails with a server error. */
  serverErrorRate?: number;
  /** Chance that a stream breaks halfway through (after some text). */
  midStreamFailRate?: number;
  /** Tokenizer the providers use when counting. */
  tokenizer?: { charsPerToken: number; perNonAscii: number };
  /** Output length for each answer, at most the request's limit. */
  outputTokens?: (max: number) => number;
  catalog?: ProviderConfig[];
}

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export class World {
  readonly log: SimRequestLog[] = [];
  private uses = new Map<string, Use[]>();
  private o: Required<Omit<WorldOptions, "catalog">> & { catalog: ProviderConfig[] };

  constructor(opts: WorldOptions) {
    this.o = {
      truthFactor: 1,
      serverErrorRate: 0,
      midStreamFailRate: 0,
      tokenizer: TOKENIZERS.english,
      outputTokens: (max) => Math.min(max, 150 + Math.floor(opts.random.next() * 650)),
      catalog: CATALOG,
      ...opts,
    };
  }

  /** The limits a provider really enforces, and the key they're counted under. */
  private truth(provider: ProviderId, model: string): { key: string; limits: QuotaLimits } {
    const p = this.o.catalog.find((c) => c.id === provider)!;
    const scoped = p.limitScope === "provider";
    const base = (scoped ? p.limits : p.models.find((m) => m.id === model)?.limits) ?? {};
    const f = this.o.truthFactor;
    const scale = (n?: number) => (n === undefined ? undefined : Math.max(1, Math.floor(n * f)));
    return {
      key: scoped ? provider : `${provider}/${model}`,
      limits: {
        requestsPerMinute: scale(base.requestsPerMinute),
        requestsPerDay: scale(base.requestsPerDay),
        tokensPerMinute: scale(base.tokensPerMinute),
        tokensPerDay: scale(base.tokensPerDay),
      },
    };
  }

  /** How long until the request would be allowed, or 0 if it is now. */
  private wait(key: string, limits: QuotaLimits, tokens: number): number {
    const now = this.o.clock.now();
    const list = (this.uses.get(key) ?? []).filter((u) => u.t > now - DAY);
    this.uses.set(key, list);
    const minute = list.filter((u) => u.t > now - MINUTE);
    const sum = (l: Use[]) => l.reduce((n, u) => n + u.tokens, 0);
    const waits: number[] = [];
    if (limits.requestsPerMinute !== undefined && minute.length >= limits.requestsPerMinute) waits.push(minute[0].t + MINUTE - now);
    if (limits.tokensPerMinute !== undefined && sum(minute) + tokens > limits.tokensPerMinute) waits.push((minute[0]?.t ?? now) + MINUTE - now);
    if (limits.requestsPerDay !== undefined && list.length >= limits.requestsPerDay) waits.push(list[0].t + DAY - now);
    if (limits.tokensPerDay !== undefined && sum(list) + tokens > limits.tokensPerDay) waits.push((list[0]?.t ?? now) + DAY - now);
    return waits.length ? Math.max(1, ...waits) : 0;
  }

  adapter = (id: ProviderId): ProviderAdapter => {
    const o = this.o;
    const log = this.log;
    const uses = this.uses;
    const truth = (provider: ProviderId, model: string) => this.truth(provider, model);
    const waitFor = (key: string, limits: QuotaLimits, tokens: number) => this.wait(key, limits, tokens);
    return {
      id,
      async *stream(req: ChatRequest): AsyncIterable<StreamEvent> {
        const { key, limits } = truth(id, req.model);
        const input = req.messages.reduce((n, m) => n + trueTokens(m.content, o.tokenizer) + 4, 0);
        const entry: SimRequestLog = { t: o.clock.now(), provider: id, model: req.model, messages: req.messages, outcome: "answered" };
        log.push(entry);

        const wait = waitFor(key, limits, input);
        if (wait > 0) {
          entry.outcome = "rate_limited";
          o.clock.advance(150);
          // About half the providers say how long to wait.
          throw new ProviderError("rate_limit", "Rate limited", { status: 429, retryAfterMs: o.random.chance(0.5) ? wait : undefined });
        }
        if (o.random.chance(o.serverErrorRate)) {
          entry.outcome = "failed";
          o.clock.advance(800);
          throw new ProviderError("server", "Internal error", { status: 500 });
        }

        const output = o.outputTokens(req.maxOutputTokens ?? 2048);
        uses.get(key)!.push({ t: o.clock.now(), tokens: input + output });
        o.clock.advance(Math.round(o.random.between(300, 1200)));
        yield { type: "text", text: `Answer from ${req.model}. ` };
        if (o.random.chance(o.midStreamFailRate)) {
          entry.outcome = "failed";
          throw new ProviderError("network", "Connection dropped", {});
        }
        o.clock.advance(Math.round(output * o.random.between(5, 25)));
        yield { type: "text", text: "The rest of the answer." };
        yield { type: "usage", usage: { inputTokens: input, outputTokens: output } };
      },
    };
  };
}

/** A student-ish message of about `chars` characters. */
export function filler(random: Rng, chars: number, prefix = ""): string {
  const words = ["the", "normal", "form", "key", "table", "query", "index", "join", "relation", "attribute", "example", "why", "does", "explain", "step", "proof", "graph", "tree", "node", "value"];
  let s = prefix;
  while (s.length < chars) s += (s ? " " : "") + random.pick(words);
  return s.slice(0, Math.max(chars, prefix.length));
}
