/**
 * Evaluation scenarios. Each one drives the real SynqAI code in the
 * simulated world (sim.ts) and returns numbers for the report.
 */
import { buildLeaderboard, type RunRecord } from "../lib/leaderboard/leaderboard";
import { buildConversation, buildSummaryRequest, EMPTY_MEMORY, messagesToFold, type MemoryState } from "../lib/memory/memory";
import { CATALOG } from "../lib/providers/catalog";
import type { ChatMessage, ProviderId } from "../lib/providers/types";
import { QuotaTracker } from "../lib/quota/tracker";
import { makeFileText } from "../lib/files/files";
import { alertToShow, budget, closeAlert, type AlertsSeen } from "../lib/router/budget";
import { compare } from "../lib/router/compare";
import { SpendTracker } from "../lib/router/cost";
import { NoModelAvailableError, route, type ModelRef } from "../lib/router/router";
import { estimateMessages, estimateTokens } from "../lib/router/tokens";
import { Clock, filler, rng, TOKENIZERS, World, type Rng } from "./sim";

const SYSTEM = "You are SynqAI, a helpful study assistant for students.";
const MINUTE = 60_000;
const FREE_KEYS: ProviderId[] = ["gemini", "groq", "cerebras", "nvidia", "mistral", "openrouter"];
const keysFor = (ids: ProviderId[]) => Object.fromEntries(ids.map((id) => [id, "sim-key"]));

const pct = (n: number, d: number) => (d === 0 ? 0 : (100 * n) / d);
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const quantile = (xs: number[], q: number) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};

// =====================================================================
// 1. Quota exhaustion: a day of studying, and an exam-eve burst
// =====================================================================

interface Question {
  at: number;
  conversation: number;
  text: string;
}

export interface Workload {
  name: string;
  about: string;
  make: (random: Rng, start: number) => Question[];
}

/** Arrivals with think time between questions; conversations of 3–12 turns; some open with a pasted document. */
function workload(opts: { hours: number; thinkSec: [number, number]; docChance: number; docChars: [number, number] }) {
  return (random: Rng, start: number): Question[] => {
    const out: Question[] = [];
    let t = start;
    let conversation = 0;
    let left = 0;
    while (t < start + opts.hours * 60 * MINUTE) {
      let text = filler(random, random.int(40, 400), "Explain");
      if (left === 0) {
        conversation++;
        left = random.int(3, 12);
        if (random.chance(opts.docChance)) text = filler(random, random.int(...opts.docChars), "From my notes:") + "\n\nSummarise this.";
      }
      out.push({ at: t, conversation, text });
      left--;
      t += random.int(opts.thinkSec[0], opts.thinkSec[1]) * 1000;
    }
    return out;
  };
}

export const WORKLOADS: Workload[] = [
  {
    name: "Study day",
    about: "14 hours, a question every 15–55 s (≈ 1,450 questions), conversations of 3–12 turns, 10% opening with pasted notes (2–6k tokens)",
    make: workload({ hours: 14, thinkSec: [15, 55], docChance: 0.1, docChars: [8_000, 24_000] }),
  },
  {
    name: "Exam-eve burst",
    about: "45 minutes, a question every 3–10 s (≈ 410 questions), 60% of conversations opening with a long chapter (10–20k tokens), to test per-minute limits",
    make: workload({ hours: 0.75, thinkSec: [3, 10], docChance: 0.6, docChars: [40_000, 80_000] }),
  },
];

export interface Policy {
  name: string;
  about: string;
  keys: ProviderId[];
  /** false: forget everything between questions (only reacts to errors). */
  remembers: boolean;
}

export const POLICIES: Policy[] = [
  { name: "One free provider", about: "Only a Gemini key, no switching (what a student does today)", keys: ["gemini"], remembers: true },
  { name: "Retry on error", about: "All six free keys, switches only after a provider refuses (no quota tracking)", keys: FREE_KEYS, remembers: false },
  { name: "SynqAI", about: "All six free keys, predicts limits and switches before hitting them", keys: FREE_KEYS, remembers: true },
];

export interface QuotaResult {
  workload: string;
  policy: string;
  truthFactor: number;
  questions: number;
  answered: number;
  /** Answered only after waiting (≤ 2 min) for a model to free up. */
  waited: number;
  unanswered: number;
  /** Requests a provider refused with a rate limit. */
  refused: number;
  serverFailures: number;
  attemptsPerAnswer: number;
  p95Attempts: number;
  switchesPerAnswer: number;
  modelsUsed: number;
  context: { full: number; trimmedWithNotice: number; broken: number };
}

const MAX_WAIT = 2 * MINUTE;

export async function runQuota(w: Workload, policy: Policy, opts: { truthFactor: number; seed: number; serverErrorRate?: number; midStreamFailRate?: number }): Promise<QuotaResult> {
  const random = rng(opts.seed);
  const clock = new Clock();
  const world = new World({ clock, random, truthFactor: opts.truthFactor, serverErrorRate: opts.serverErrorRate ?? 0.02, midStreamFailRate: opts.midStreamFailRate ?? 0.01 });
  const questions = w.make(rng(opts.seed + 1), clock.now());
  let tracker = new QuotaTracker({ now: clock.now });
  const spend = new SpendTracker({ now: clock.now });
  const conversations = new Map<number, ChatMessage[]>();

  const r: QuotaResult = {
    workload: w.name, policy: policy.name, truthFactor: opts.truthFactor, questions: questions.length,
    answered: 0, waited: 0, unanswered: 0, refused: 0, serverFailures: 0, attemptsPerAnswer: 0, p95Attempts: 0, switchesPerAnswer: 0, modelsUsed: 0,
    context: { full: 0, trimmedWithNotice: 0, broken: 0 },
  };
  const attempts: number[] = [];
  let switches = 0;
  const used = new Set<string>();

  const ask = async (messages: ChatMessage[]) => {
    const events = [];
    for await (const e of route(messages, { keys: keysFor(policy.keys) }, { tracker, spend, createAdapter: world.adapter })) events.push(e);
    return events;
  };

  for (const q of questions) {
    if (clock.now() < q.at) clock.t = q.at;
    if (!policy.remembers) tracker = new QuotaTracker({ now: clock.now });
    const history = conversations.get(q.conversation) ?? [];
    const messages: ChatMessage[] = [{ role: "system", content: SYSTEM }, ...history, { role: "user", content: q.text }];
    const logStart = world.log.length;

    let events;
    try {
      events = await ask(messages);
    } catch (e) {
      if (!(e instanceof NoModelAvailableError)) throw e;
      if (e.retryAt && e.retryAt - clock.now() <= MAX_WAIT) {
        clock.t = e.retryAt;
        try {
          events = await ask(messages);
          r.waited++;
        } catch (e2) {
          if (!(e2 instanceof NoModelAvailableError)) throw e2;
        }
      }
    }
    const tried = world.log.slice(logStart);
    r.refused += tried.filter((l) => l.outcome === "rate_limited").length;
    r.serverFailures += tried.filter((l) => l.outcome === "failed").length;
    if (!events) {
      r.unanswered++;
      continue;
    }

    r.answered++;
    attempts.push(tried.length);
    const done = events.find((e) => e.type === "done")!;
    if (done.type !== "done") throw new Error("unreachable");
    used.add(`${done.provider}/${done.model}`);
    switches += events.filter((e) => e.type === "fallback").length;

    // Did the answering model get the conversation? Whole, or the newest part with a notice.
    const got = tried.at(-1)!.messages;
    const lastAttempt = [...events].reverse().find((e) => e.type === "attempt");
    const dropped = lastAttempt?.type === "attempt" ? lastAttempt.droppedMessages : 0;
    const same = (a: ChatMessage[], b: ChatMessage[]) => a.length === b.length && a.every((m, i) => m.role === b[i].role && m.content === b[i].content);
    if (same(got, messages)) r.context.full++;
    else if (dropped > 0 && same(got.slice(1), messages.slice(1 + dropped)) && got[0].content === SYSTEM) r.context.trimmedWithNotice++;
    else r.context.broken++;
    // A broken stream must not leave half an answer behind: every attempt saw the same conversation.
    if (tried.some((l) => !same(l.messages.slice(-1), messages.slice(-1)))) r.context.broken++;

    const answerChars = (done.usage.outputTokens ?? 300) * 4;
    conversations.set(q.conversation, [...history, { role: "user", content: q.text }, { role: "assistant", content: filler(random, answerChars) }]);
  }

  r.attemptsPerAnswer = mean(attempts);
  r.p95Attempts = quantile(attempts, 0.95);
  r.switchesPerAnswer = r.answered ? switches / r.answered : 0;
  r.modelsUsed = used.size;
  return r;
}

// =====================================================================
// 2. A switch in the middle of an answer
// =====================================================================

export interface MidStreamResult {
  trials: number;
  partialDiscarded: number;
  sameConversation: number;
  answered: number;
}

/** The first model breaks after sending some text; the next one must get exactly the same conversation, and the UI must clear the half answer. */
export async function runMidStream(trials: number, seed: number): Promise<MidStreamResult> {
  const r: MidStreamResult = { trials, partialDiscarded: 0, sameConversation: 0, answered: 0 };
  for (let i = 0; i < trials; i++) {
    const random = rng(seed + i);
    const clock = new Clock();
    let first = true;
    const world = new World({ clock, random });
    const adapter = (id: ProviderId) => {
      const inner = world.adapter(id);
      return {
        id,
        async *stream(req: Parameters<typeof inner.stream>[0], key: string) {
          if (first) {
            first = false;
            yield { type: "text" as const, text: "Half an ans" };
            const { ProviderError } = await import("../lib/providers/errors");
            throw new ProviderError("network", "Connection dropped");
          }
          yield* inner.stream(req, key);
        },
      };
    };
    const turns = random.int(1, 8);
    const messages: ChatMessage[] = [{ role: "system", content: SYSTEM }];
    for (let t = 0; t < turns; t++) messages.push({ role: "user", content: filler(random, 200) }, { role: "assistant", content: filler(random, 800) });
    messages.push({ role: "user", content: "And the next step?" });
    const sent: ChatMessage[][] = [];
    const watched = (id: ProviderId) => {
      const a = adapter(id);
      return { id, stream: (req: Parameters<typeof a.stream>[0], key: string) => (sent.push(req.messages), a.stream(req, key)) };
    };
    const events = [];
    for await (const e of route(messages, { keys: keysFor(FREE_KEYS) }, { tracker: new QuotaTracker({ now: clock.now }), spend: new SpendTracker({ now: clock.now }), createAdapter: watched })) events.push(e);
    const fallback = events.find((e) => e.type === "fallback");
    if (fallback?.type === "fallback" && fallback.discardText) r.partialDiscarded++;
    if (sent.length >= 2 && JSON.stringify(sent[0]) === JSON.stringify(sent[1])) r.sameConversation++;
    if (events.some((e) => e.type === "done")) r.answered++;
  }
  return r;
}

// =====================================================================
// 3. The spending cap
// =====================================================================

export interface CapResult {
  tokenizer: string;
  trials: number;
  paidReplies: number;
  overCap: number;
  worstOverUsd: number;
  /** Share of the cap actually usable before the router stops, averaged. */
  meanUse: number;
}

function promptFor(kind: keyof typeof TOKENIZERS, random: Rng, chars: number): string {
  if (kind === "hindi") return "समझाइए ".repeat(Math.ceil(chars / 7)).slice(0, chars);
  if (kind === "emoji") return filler(random, chars * 0.6) + " 🙂📚✨".repeat(Math.ceil(chars / 12));
  if (kind === "hex") return Array.from({ length: chars }, () => "0123456789abcdef"[random.int(0, 15)]).join("");
  return filler(random, chars, kind === "code" ? "def f(x): return {x: [x]}" : "");
}

/**
 * Random caps and random paid requests until the router stops. Providers
 * count tokens their own way (the tokenizer) and replies are often as long
 * as allowed. The cap must never be passed.
 */
export async function runCap(kind: keyof typeof TOKENIZERS, trials: number, seed: number): Promise<CapResult> {
  const r: CapResult = { tokenizer: kind, trials, paidReplies: 0, overCap: 0, worstOverUsd: 0, meanUse: 0 };
  const uses: number[] = [];
  for (let i = 0; i < trials; i++) {
    const random = rng(seed + i);
    const clock = new Clock();
    const world = new World({
      clock,
      random,
      tokenizer: TOKENIZERS[kind],
      outputTokens: (max) => (random.chance(0.4) ? max : random.int(50, max)),
    });
    const spend = new SpendTracker({ now: clock.now });
    const cap = Math.round(random.between(0.05, 3) * 100) / 100;
    const keys = { anthropic: "k", openai: "k" };
    const order: ModelRef[] = random.chance(0.5)
      ? CATALOG.filter((p) => p.lane === "paid").flatMap((p) => p.models.map((m) => ({ provider: p.id, model: m.id })))
      : [{ provider: "anthropic", model: random.pick(["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"]) }];
    for (let n = 0; n < 400; n++) {
      const messages: ChatMessage[] = [{ role: "system", content: SYSTEM }, { role: "user", content: promptFor(kind, random, random.int(200, 60_000)) }];
      try {
        for await (const e of route(
          messages,
          { keys, order, paid: { enabled: true, monthlyCapUsd: cap, approval: "auto" }, maxOutputTokens: random.pick([512, 2048, 8192]) },
          { tracker: new QuotaTracker({ now: clock.now }), spend, createAdapter: world.adapter },
        )) {
          if (e.type === "done") r.paidReplies++;
        }
      } catch (e) {
        if (e instanceof NoModelAvailableError && e.reason === "cap_reached") break;
        if (e instanceof NoModelAvailableError) continue;
        throw e;
      }
      clock.advance(MINUTE);
    }
    const spent = spend.spentThisMonth();
    if (spent > cap + 1e-9) {
      r.overCap++;
      r.worstOverUsd = Math.max(r.worstOverUsd, spent - cap);
    }
    uses.push(spent / cap);
  }
  r.meanUse = mean(uses);
  return r;
}

// =====================================================================
// 4. Memory: tokens sent over a long chat
// =====================================================================

export interface MemoryResult {
  turns: number;
  withoutTokens: number;
  withTokens: number;
  summaryRequests: number;
  /** Requests over 6k tokens: too big for Groq's smallest models in one minute. */
  withoutOver6k: number;
  withOver6k: number;
  lastWithout: number;
  lastWith: number;
}

export function runMemory(turns: number, seed: number): MemoryResult {
  const random = rng(seed);
  let memory: MemoryState = { ...EMPTY_MEMORY };
  const history: { id: string; role: "user" | "assistant"; content: string }[] = [];
  const r: MemoryResult = { turns, withoutTokens: 0, withTokens: 0, summaryRequests: 0, withoutOver6k: 0, withOver6k: 0, lastWithout: 0, lastWith: 0 };
  for (let t = 0; t < turns; t++) {
    history.push({ id: `u${t}`, role: "user", content: filler(random, random.int(60, 400), "Explain") });
    const fold = messagesToFold(history, memory);
    if (fold) {
      // One free request folds older messages into a ~200-word summary.
      r.summaryRequests++;
      r.withTokens += estimateMessages(buildSummaryRequest(memory.summary?.text, fold, memory.notes)) + 300;
      memory = { ...memory, summary: { text: filler(random, 1_200, "Summary:"), coveredUntil: fold.at(-1)!.id, messages: (memory.summary?.messages ?? 0) + fold.length, updatedAt: 0 } };
    }
    const without = estimateMessages([{ role: "system", content: SYSTEM }, ...history]);
    const withMem = estimateMessages(buildConversation(SYSTEM, history, memory).messages);
    r.withoutTokens += without;
    r.withTokens += withMem;
    if (without + 1024 > 6000) r.withoutOver6k++;
    if (withMem + 1024 > 6000) r.withOver6k++;
    r.lastWithout = without;
    r.lastWith = withMem;
    history.push({ id: `a${t}`, role: "assistant", content: filler(random, random.int(800, 2_400)) });
  }
  return r;
}

// =====================================================================
// 5. Compare mode
// =====================================================================

export interface CompareResult {
  rounds: number;
  allAnswered: number;
  someAnswered: number;
  noneAnswered: number;
  /** In rounds where a model failed, the others still answered. */
  isolated: number;
  roundsWithFailure: number;
}

export async function runCompare(rounds: number, seed: number): Promise<CompareResult> {
  const r: CompareResult = { rounds, allAnswered: 0, someAnswered: 0, noneAnswered: 0, isolated: 0, roundsWithFailure: 0 };
  const random = rng(seed);
  const clock = new Clock();
  const world = new World({ clock, random, serverErrorRate: 0.1 });
  const tracker = new QuotaTracker({ now: clock.now });
  const picks: ModelRef[] = [
    { provider: "gemini", model: "gemini-3.5-flash-lite" },
    { provider: "groq", model: "llama-3.3-70b-versatile" },
    { provider: "cerebras", model: "gpt-oss-120b" },
  ];
  for (let i = 0; i < rounds; i++) {
    const done = new Set<number>();
    const failed = new Set<number>();
    for await (const e of compare(
      [{ role: "system", content: SYSTEM }, { role: "user", content: filler(random, 200, "Explain") }],
      picks,
      { keys: keysFor(FREE_KEYS) },
      { tracker, spend: new SpendTracker({ now: clock.now }), createAdapter: world.adapter },
    )) {
      if (e.type === "done") done.add(e.index);
      if (e.type === "error") failed.add(e.index);
    }
    if (done.size === 3) r.allAnswered++;
    else if (done.size > 0) r.someAnswered++;
    else r.noneAnswered++;
    if (failed.size > 0) {
      r.roundsWithFailure++;
      if (done.size === 3 - failed.size) r.isolated++;
    }
    clock.advance(random.int(20, 60) * 1000);
  }
  return r;
}

// =====================================================================
// 6. Files: what fits where
// =====================================================================

export interface FileRow {
  label: string;
  rawTokens: number;
  keptTokens: number;
  truncated: boolean;
  /** Free models whose context and per-minute token limit can take the file plus a reply. */
  fits: number;
  of: number;
}

export function runFiles(seed: number): FileRow[] {
  const random = rng(seed);
  const free = CATALOG.filter((p) => p.lane === "free").flatMap((p) => p.models.map((m) => ({ p, m })));
  const docs = [
    { label: "Lecture notes, 5 pages", chars: 12_000 },
    { label: "Textbook chapter, 30 pages", chars: 75_000 },
    { label: "Full textbook, 300 pages", chars: 750_000 },
    { label: "Marks sheet CSV, 5,000 rows", chars: 140_000, csv: true },
  ];
  return docs.map((d) => {
    const raw = d.csv
      ? ["roll,name,dbms,os,cn", ...Array.from({ length: 5000 }, (_, i) => `${i},student${i},${random.int(30, 99)},${random.int(30, 99)},${random.int(30, 99)}`)].join("\n")
      : filler(random, d.chars);
    const f = makeFileText(d.label, d.csv ? "csv" : "pdf", raw);
    const need = f.tokens + 300 + 2048;
    const fits = free.filter(({ p, m }) => {
      const tpm = (p.limitScope === "provider" ? p.limits : m.limits)?.tokensPerMinute ?? Infinity;
      return need <= m.contextWindow && need <= tpm;
    }).length;
    return { label: d.label, rawTokens: estimateTokens(raw), keptTokens: f.tokens, truncated: f.truncated, fits, of: free.length };
  });
}

// =====================================================================
// 7. Budget alerts over a month
// =====================================================================

export interface BudgetCheck {
  label: string;
  ok: boolean;
}

export function runBudget(): BudgetCheck[] {
  const cap = 2;
  const start = Date.UTC(2026, 11, 1);
  let seen: AlertsSeen | null = null;
  const shown: { day: number; level: string; share: number }[] = [];
  let spent = 0;
  for (let day = 0; day < 31; day++) {
    const now = start + day * 86_400_000;
    spent = Math.min(cap, spent + 0.09);
    const b = budget(spent, cap);
    const level = alertToShow(b, seen, now, true);
    if (level) {
      shown.push({ day, level, share: spent / cap });
      seen = closeAlert(seen, level, now); // the student closes it
    }
  }
  const nextMonth = Date.UTC(2027, 0, 2);
  return [
    { label: "No alert below 80% of the cap", ok: shown.every((s) => s.share >= 0.8) },
    { label: "The 80% warning shows once, then stays closed", ok: shown.filter((s) => s.level === "warn").length === 1 },
    { label: "A separate alert when the cap is reached", ok: shown.filter((s) => s.level === "reached").length === 1 },
    { label: "Closed alerts come back in a new month", ok: alertToShow(budget(1.7, cap), seen, nextMonth, true) === "warn" },
  ];
}

// =====================================================================
// 8. Leaderboard: does it find the student's real favourite?
// =====================================================================

export interface LeaderboardResult {
  answersPerModel: number;
  trials: number;
  bestFirst: number;
  /** Ceiling: ranking purely by the share of 👍 among the votes, from the same data. */
  votesOnlyFirst: number;
}

/**
 * Three models with different "true" quality (chance the student likes an
 * answer: 75%, 62%, 50%) and speeds. The student rates 40% of answers. How
 * often is the truly best model ranked first?
 */
export function runLeaderboard(answersPerModel: number, trials: number, seed: number): LeaderboardResult {
  const models = [
    { model: "best", like: 0.75, ttft: 900 },
    { model: "middle", like: 0.62, ttft: 500 },
    { model: "worst", like: 0.5, ttft: 400 },
  ];
  let bestFirst = 0;
  let votesOnlyFirst = 0;
  for (let i = 0; i < trials; i++) {
    const random = rng(seed + i);
    const log: RunRecord[] = [];
    for (const m of models) {
      for (let a = 0; a < answersPerModel; a++) {
        const rated = random.chance(0.4);
        log.push({
          id: `${m.model}${a}`, t: 0, provider: "groq", model: m.model, topic: "general", outcome: "answered",
          firstTokenMs: Math.round(m.ttft * random.between(0.7, 1.5)),
          ...(rated ? { rating: random.chance(m.like) ? 1 : -1 } : {}),
        });
      }
    }
    if (buildLeaderboard(log)[0].model === "best") bestFirst++;
    const share = (m: string) => {
      const votes = log.filter((r) => r.model === m && r.rating);
      return votes.length ? votes.filter((r) => r.rating === 1).length / votes.length : 0.5;
    };
    const top = Math.max(...models.map((m) => share(m.model)));
    // Ties count as a fair share of a win.
    const tied = models.filter((m) => share(m.model) === top);
    if (tied.some((m) => m.model === "best")) votesOnlyFirst += 1 / tied.length;
  }
  return { answersPerModel, trials, bestFirst, votesOnlyFirst };
}

export { pct };
