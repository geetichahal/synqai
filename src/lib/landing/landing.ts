/**
 * Logic behind the landing page: the free-quota calculator and the
 * simulated switching demo. Plain functions, so both can be tested.
 */
import type { ProviderConfig, ProviderId } from "../providers/types";

// ---------- "Your free quota, added up" ----------

export interface ProviderAllowance {
  id: ProviderId;
  name: string;
  /** Requests per day across this provider's free models, if it has a known daily limit. */
  requestsPerDay?: number;
  /** Requests per minute, for providers with no daily limit. */
  requestsPerMinute?: number;
  models: number;
}

/**
 * The free daily allowance of each free provider. Per-model limits add up
 * (each Groq model has its own), a provider-wide limit counts once.
 */
export function freeAllowances(catalog: ProviderConfig[]): ProviderAllowance[] {
  return catalog
    .filter((p) => p.lane === "free")
    .map((p) => {
      const limits = p.limitScope === "provider" ? [p.limits ?? {}] : p.models.map((m) => m.limits ?? {});
      const daily = limits.map((l) => l.requestsPerDay);
      const perMinute = limits.map((l) => l.requestsPerMinute);
      return {
        id: p.id,
        name: p.name,
        requestsPerDay: daily.every((d) => d !== undefined) ? daily.reduce((a, b) => a! + b!, 0) : undefined,
        requestsPerMinute: perMinute.every((d) => d !== undefined) ? perMinute.reduce((a, b) => a! + b!, 0) : undefined,
        models: p.models.length,
      };
    });
}

export interface QuotaTotal {
  requestsPerDay: number;
  /** Picked providers with no daily limit (only a per-minute one), so the total is "at least". */
  uncapped: ProviderAllowance[];
  models: number;
}

export function addUp(allowances: ProviderAllowance[], picked: Set<ProviderId>): QuotaTotal {
  const chosen = allowances.filter((a) => picked.has(a.id));
  return {
    requestsPerDay: chosen.reduce((n, a) => n + (a.requestsPerDay ?? 0), 0),
    uncapped: chosen.filter((a) => a.requestsPerDay === undefined),
    models: chosen.reduce((n, a) => n + a.models, 0),
  };
}

// ---------- The switching demo ----------

export interface DemoModel {
  name: string;
  /** Free quota left, 0..1. */
  left: number;
}

export interface DemoTurn {
  question: string;
  answer: string;
  /** Index of the model that answered, or -1 when all were used up. */
  by: number;
  /** Models that were tried and had run out, in order. */
  skipped: number[];
}

export interface DemoState {
  models: DemoModel[];
  turns: DemoTurn[];
  next: number;
}

/** Each simulated question uses this much of a model's quota. */
export const DEMO_COST = 1 / 3;

export const DEMO_QA: { question: string; answer: string }[] = [
  {
    question: "What is a binary search?",
    answer: "It finds an item in a sorted list by checking the middle, then throwing away the half that can't contain it. Each step halves the search, so it takes about log₂(n) steps.",
  },
  {
    question: "Give me an example with 8 numbers",
    answer: "Find 23 in [3, 8, 12, 17, 23, 31, 40, 52]. Middle is 17, too small, keep the right half. Middle of [23, 31, 40, 52] is 31, too big. Then 23: found in 3 steps.",
  },
  {
    question: "Why is it faster than checking one by one?",
    answer: "Checking one by one can take n steps. Halving takes log₂(n): for a million items that's about 20 checks instead of a million.",
  },
  {
    question: "When can't I use it?",
    answer: "When the list isn't sorted, or when you can't jump to the middle quickly (like a linked list). Sorting first costs more than one linear search.",
  },
  {
    question: "Quiz me: 2 quick questions",
    answer: "1) How many checks for 1,024 sorted items, at most? 2) What must be true about the list first? (Answers: about 10, and it must be sorted.)",
  },
];

export function demoStart(names: string[]): DemoState {
  return { models: names.map((name) => ({ name, left: 1 })), turns: [], next: 0 };
}

/**
 * Ask the next question: the first model with enough quota answers, the ones
 * before it that ran out are recorded as switches. Like the real router.
 */
export function demoAsk(state: DemoState): DemoState {
  const qa = DEMO_QA[state.next % DEMO_QA.length];
  const skipped: number[] = [];
  let by = -1;
  for (let i = 0; i < state.models.length; i++) {
    if (state.models[i].left >= DEMO_COST - 1e-9) {
      by = i;
      break;
    }
    skipped.push(i);
  }
  const models = state.models.map((m, i) => (i === by ? { ...m, left: Math.max(0, m.left - DEMO_COST) } : m));
  return { models, turns: [...state.turns, { ...qa, by, skipped }], next: state.next + 1 };
}

/** "Use it up": drain one model, as if its free quota ran out. */
export function demoDrain(state: DemoState, index: number): DemoState {
  return { ...state, models: state.models.map((m, i) => (i === index ? { ...m, left: 0 } : m)) };
}

/** A new day: every free quota is back. */
export function demoRefill(state: DemoState): DemoState {
  return { ...state, models: state.models.map((m) => ({ ...m, left: 1 })) };
}
