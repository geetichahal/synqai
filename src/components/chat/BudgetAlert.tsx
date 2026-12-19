"use client";
/** Warns in the chat when paid spending nears or reaches the monthly cap. */
import Link from "next/link";
import { formatUsd } from "@/lib/client/labels";
import { resetDate, useBudget } from "@/lib/client/use-budget";

export function BudgetAlert() {
  const { budget: b, alert, close, now } = useBudget();
  if (!alert) return null;
  const reached = alert === "reached";
  return (
    <div
      role="alert"
      className={`animate-rise mb-2 flex items-start gap-3 rounded-theme-lg border-theme bg-surface px-4 py-3 text-sm shadow-theme-sm ${
        reached ? "border-l-4 border-l-danger" : "border-l-4 border-l-warn"
      }`}
    >
      <span className={`mt-0.5 shrink-0 font-bold ${reached ? "text-danger" : "text-warn"}`} aria-hidden="true">
        {reached ? "■" : "▲"}
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{reached ? "Monthly spending cap reached" : "You're close to your spending cap"}</p>
        <p className="mt-0.5 text-xs text-muted">
          {reached
            ? `${formatUsd(b.spentUsd)} of ${formatUsd(b.capUsd)} spent. Paid replies are paused until ${resetDate(now)}; free models still work.`
            : `${formatUsd(b.spentUsd)} of ${formatUsd(b.capUsd)} spent (${Math.round(b.share * 100)}%), ${formatUsd(b.remainingUsd)} left until ${resetDate(now)}. Paid replies stop a little before the cap, so the longest possible answer still fits.`}
        </p>
        <Link href="/settings#paid" className="mt-1 inline-block text-xs font-medium text-accent underline-offset-4 hover:underline">
          Change the cap or warning
        </Link>
      </div>
      <button type="button" onClick={close} aria-label="Dismiss" className="shrink-0 rounded-full px-2 text-muted hover:bg-surface-2 hover:text-text">
        ×
      </button>
    </div>
  );
}
