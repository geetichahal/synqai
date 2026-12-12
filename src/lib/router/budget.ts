/**
 * Budget alerts for the paid lane: warn the student as spending approaches
 * their monthly cap, before the cap stops paid replies.
 */

/** Warning levels the student can pick, as a share of the cap. */
export const WARN_LEVELS = [0.5, 0.7, 0.8, 0.9] as const;
export const DEFAULT_WARN_AT = 0.8;

export type BudgetLevel = "ok" | "warn" | "reached";

export interface Budget {
  spentUsd: number;
  capUsd: number;
  remainingUsd: number;
  /** spent / cap, 0..1 (1 when there is no cap). */
  share: number;
  level: BudgetLevel;
}

export function budget(spentUsd: number, capUsd: number, warnAt = DEFAULT_WARN_AT): Budget {
  const share = capUsd > 0 ? Math.min(1, spentUsd / capUsd) : spentUsd > 0 ? 1 : 0;
  const remainingUsd = Math.max(0, capUsd - spentUsd);
  // Below a cent left, nothing paid can run: treat it as reached.
  const level: BudgetLevel = capUsd <= 0 || remainingUsd < 0.01 ? "reached" : share >= warnAt ? "warn" : "ok";
  return { spentUsd, capUsd, remainingUsd, share, level };
}

/** The UTC month a spend belongs to, as the spending tracker counts it ("2026-12"). */
export function monthKey(t: number): string {
  return new Date(t).toISOString().slice(0, 7);
}

/** When the monthly spend starts again at 0: the first of next month, UTC. */
export function nextReset(t: number): number {
  const d = new Date(t);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
}

/** Alerts the student has closed this month, so each shows once. */
export interface AlertsSeen {
  month: string;
  levels: BudgetLevel[];
}

/** Which alert to show now, if any: the most serious one not yet closed this month. */
export function alertToShow(b: Budget, seen: AlertsSeen | null, now: number, paidEnabled: boolean): BudgetLevel | null {
  if (b.level === "ok" || (!paidEnabled && b.spentUsd === 0)) return null;
  const closed = seen?.month === monthKey(now) ? seen.levels : [];
  return closed.includes(b.level) ? null : b.level;
}

export function closeAlert(seen: AlertsSeen | null, level: BudgetLevel, now: number): AlertsSeen {
  const month = monthKey(now);
  const levels = seen?.month === month ? seen.levels : [];
  return { month, levels: levels.includes(level) ? levels : [...levels, level] };
}

/**
 * Before a paid reply: what the most it could cost would do to the budget.
 * "warn" if it could cross the warning level, "reached" if it could use up
 * (nearly) all of what's left.
 */
export function replyImpact(spentUsd: number, maxUsd: number, capUsd: number, warnAt = DEFAULT_WARN_AT): BudgetLevel {
  const before = budget(spentUsd, capUsd, warnAt);
  const after = budget(spentUsd + maxUsd, capUsd, warnAt);
  if (after.share >= 0.95 && before.share < 0.95) return "reached";
  if (after.level !== "ok" && before.level === "ok") return "warn";
  return "ok";
}
