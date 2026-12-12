"use client";
/** The paid-lane budget right now, and which alert (if any) to show. */
import { useMemo } from "react";
import { alertToShow, budget, closeAlert, DEFAULT_WARN_AT, nextReset, type Budget, type BudgetLevel } from "../router/budget";
import { SpendTracker } from "../router/cost";
import { budgetAlertsStore, settingsStore, spendStore, useStore } from "./store";
import { useNow } from "./use-now";

export const resetDate = (t: number) =>
  new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", timeZone: "UTC" }).format(nextReset(t));

export function useBudget(): { budget: Budget; warnAt: number; alert: BudgetLevel | null; close: () => void; now: number } {
  const settings = useStore(settingsStore);
  const spendState = useStore(spendStore);
  const seen = useStore(budgetAlertsStore);
  const now = useNow();
  const warnAt = settings.paid.warnAt ?? DEFAULT_WARN_AT;

  return useMemo(() => {
    // now is 0 until the page is running in the browser: no alerts before then.
    const spent = now ? new SpendTracker({ state: spendState ?? undefined, now: () => now }).spentThisMonth() : 0;
    const b = budget(spent, settings.paid.monthlyCapUsd, warnAt);
    const alert = now ? alertToShow(b, seen, now, settings.paid.enabled) : null;
    return { budget: b, warnAt, alert, now, close: () => alert && budgetAlertsStore.set((s) => closeAlert(s, alert, Date.now())) };
  }, [settings.paid, spendState, seen, now, warnAt]);
}
