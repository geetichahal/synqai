/**
 * Model leaderboard: which models work best for this student, worked out
 * from their own chats (saved to their account, like everything else).
 *
 * Every answer leaves one small record: which model, what the question was
 * about, how fast the first words came, and whether it failed. The student's
 * 👍/👎 and their picks in compare mode are the votes.
 *
 * Running out of free quota is not held against a model: that's the free
 * tier, not the model. A rejected key or a too-long chat isn't either.
 */
import type { ProviderErrorKind } from "../providers/errors";
import type { ProviderId } from "../providers/types";
import type { ModelRef } from "../router/router";

export type Topic = "code" | "maths" | "writing" | "general";

export const TOPICS: { id: Topic; label: string }[] = [
  { id: "code", label: "Code" },
  { id: "maths", label: "Maths" },
  { id: "writing", label: "Writing" },
  { id: "general", label: "Everyday" },
];

export interface RunRecord {
  /** The reply's message id; `<id>:<n>` for one answer in a compare, `<id>:x<n>` for a failure. */
  id: string;
  t: number;
  provider: ProviderId;
  model: string;
  topic: Topic;
  /** failed: the provider broke or refused. limited: out of free quota (shown, not scored). */
  outcome: "answered" | "failed" | "limited";
  /** Time from sending to the first words. */
  firstTokenMs?: number;
  /** Output tokens per second once the answer started. */
  tokensPerSec?: number;
  rating?: 1 | -1;
  /** For compare answers: the compare round (the reply's id), and whether the student picked this one. */
  round?: string;
  won?: boolean;
}

export const MAX_RUNS = 1000;
/** A model needs this many answers before it gets a rank. */
export const MIN_ANSWERS = 3;

// ---------- Topic of a question ----------

const CODE =
  /```|\bc\+\+|\b(code|coding|program\w*|function|class|bug|error|exception|compile\w*|python|java|javascript|typescript|sql|html|css|react|api|regex|array|loop|algorithm|recursion|debug\w*|git|linux|terminal)\b/i;
const MATHS =
  /\$|\\(frac|int|sum|sqrt)|\b(maths?|equations?|integra\w*|derivative\w*|differentia\w*|solve|matri(x|ces)|probability|theorem|proof|calculus|algebra|geometry|statistics|eigen\w*|trigonometry|vectors?)\b|\d\s*[-+*/^=]\s*\d/i;
const WRITING =
  /\b(essay|email|e-mail|letter|paragraph|summar\w*|rewrite|rephrase|paraphrase|grammar|resume|cv|story|poem|translate|report|introduction|conclusion|cover letter|caption)\b/i;

/** A rough guess at what a question is about, from its words. */
export function topicOf(question: string): Topic {
  if (CODE.test(question)) return "code";
  if (MATHS.test(question)) return "maths";
  if (WRITING.test(question)) return "writing";
  return "general";
}

// ---------- Recording ----------

/** How a provider error counts, or null when it says nothing about the model. */
export function outcomeOf(kind: ProviderErrorKind): "failed" | "limited" | null {
  if (kind === "rate_limit") return "limited";
  if (kind === "server" || kind === "network" || kind === "bad_request") return "failed";
  return null; // auth, context_length: the key or the chat, not the model
}

/** Time to first words and tokens per second for one answer. Speed needs a long enough answer to mean anything. */
export function speedOf(t: { start: number; first?: number; end: number; outputTokens: number }): Pick<RunRecord, "firstTokenMs" | "tokensPerSec"> {
  if (t.first === undefined) return {};
  const writing = t.end - t.first;
  return {
    firstTokenMs: Math.max(0, t.first - t.start),
    ...(writing >= 300 && t.outputTokens >= 20 ? { tokensPerSec: t.outputTokens / (writing / 1000) } : {}),
  };
}

export function addRuns(log: RunRecord[], runs: RunRecord[], max = MAX_RUNS): RunRecord[] {
  if (runs.length === 0) return log;
  const next = [...log, ...runs];
  return next.length > max ? next.slice(next.length - max) : next;
}

/** Sets (or with undefined, removes) the student's vote on one answer. */
export function rateRun(log: RunRecord[], id: string, rating: 1 | -1 | undefined): RunRecord[] {
  return log.map((r) => {
    if (r.id !== id) return r;
    const next = { ...r, rating };
    if (!rating) delete next.rating;
    return next;
  });
}

/** The student chose one answer in a compare: it wins that round, the others lose it. */
export function pickWinner(log: RunRecord[], round: string, winnerId: string): RunRecord[] {
  return log.map((r) => (r.round === round && r.outcome === "answered" ? { ...r, won: r.id === winnerId } : r));
}

// ---------- The table ----------

export interface Row extends ModelRef {
  answers: number;
  failed: number;
  limited: number;
  up: number;
  down: number;
  /** Compare rounds the student judged, and how many this model won. */
  rounds: number;
  wins: number;
  /** 0–1, smoothed so one vote doesn't decide everything. */
  satisfaction: number;
  /** 0–1: answers out of answers + failures, smoothed. */
  reliability: number;
  medianFirstTokenMs?: number;
  medianTokensPerSec?: number;
  /** 0–1 relative to the fastest ranked model. */
  speed: number;
  /** 0–100. */
  score: number;
  ranked: boolean;
}

export type RankBy = "score" | "satisfaction" | "reliability" | "speed";

export const WEIGHTS = { satisfaction: 0.5, reliability: 0.3, speed: 0.2 } as const;
/** Each this-many ms slower than the quickest model to start answering costs all the speed points. */
export const SPEED_SCALE_MS = 5000;

export function median(values: number[]): number | undefined {
  if (values.length === 0) return undefined;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export interface Filter {
  topic?: Topic | "all";
  /** Only records after this time. */
  since?: number;
}

export function buildLeaderboard(log: RunRecord[], filter: Filter = {}, by: RankBy = "score"): Row[] {
  const groups = new Map<string, RunRecord[]>();
  for (const r of log) {
    if (filter.topic && filter.topic !== "all" && r.topic !== filter.topic) continue;
    if (filter.since !== undefined && r.t < filter.since) continue;
    const key = `${r.provider}/${r.model}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }

  const rows: Row[] = [...groups.values()].map((runs) => {
    const answered = runs.filter((r) => r.outcome === "answered");
    const judged = answered.filter((r) => r.won !== undefined);
    const up = answered.filter((r) => r.rating === 1).length;
    const down = answered.filter((r) => r.rating === -1).length;
    const wins = judged.filter((r) => r.won).length;
    const failed = runs.filter((r) => r.outcome === "failed").length;
    // Laplace smoothing: with no votes a model sits at 50%, and each vote moves it a little.
    const satisfaction = (up + wins + 1) / (up + down + judged.length + 2);
    const reliability = (answered.length + 1) / (answered.length + failed + 2);
    return {
      provider: runs[0].provider,
      model: runs[0].model,
      answers: answered.length,
      failed,
      limited: runs.filter((r) => r.outcome === "limited").length,
      up,
      down,
      rounds: judged.length,
      wins,
      satisfaction,
      reliability,
      medianFirstTokenMs: median(answered.flatMap((r) => (r.firstTokenMs === undefined ? [] : [r.firstTokenMs]))),
      medianTokensPerSec: median(answered.flatMap((r) => (r.tokensPerSec === undefined ? [] : [r.tokensPerSec]))),
      speed: 0,
      score: 0,
      ranked: answered.length >= MIN_ANSWERS,
    };
  });

  // Speed is relative to the quickest ranked model, which scores 1; each second slower costs a fifth.
  // (A ratio was too harsh: 0.9 s vs 0.4 s lost more points than a clearly better approval rate won.)
  const fastest = Math.min(...rows.filter((r) => r.ranked && r.medianFirstTokenMs !== undefined).map((r) => r.medianFirstTokenMs!));
  for (const r of rows) {
    r.speed =
      r.medianFirstTokenMs !== undefined && Number.isFinite(fastest)
        ? Math.min(1, Math.max(0, 1 - (r.medianFirstTokenMs - fastest) / SPEED_SCALE_MS))
        : 0.5;
    r.score = Math.round(100 * (WEIGHTS.satisfaction * r.satisfaction + WEIGHTS.reliability * r.reliability + WEIGHTS.speed * r.speed));
  }

  const value = (r: Row) => (by === "score" ? r.score : r[by]);
  return rows.sort((a, b) => Number(b.ranked) - Number(a.ranked) || value(b) - value(a) || b.answers - a.answers);
}

/** The top ranked model for each topic, if any has enough answers there. */
export function bestByTopic(log: RunRecord[], since?: number): Partial<Record<Topic, Row>> {
  const out: Partial<Record<Topic, Row>> = {};
  for (const { id } of TOPICS) {
    const top = buildLeaderboard(log, { topic: id, since })[0];
    if (top?.ranked) out[id] = top;
  }
  return out;
}

/** Puts a model first in the Auto order. */
export function moveToFront(order: ModelRef[], ref: ModelRef): ModelRef[] {
  return [ref, ...order.filter((r) => r.provider !== ref.provider || r.model !== ref.model)];
}
