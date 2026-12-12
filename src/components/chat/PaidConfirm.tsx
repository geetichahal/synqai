"use client";
import { useEffect, useRef } from "react";
import { formatUsd, modelLabel } from "@/lib/client/labels";
import { settingsStore } from "@/lib/client/store";
import type { PendingPaid } from "@/lib/client/use-chat";
import { DEFAULT_WARN_AT, replyImpact } from "@/lib/router/budget";

/** Asked before a reply is sent to a paid model. */
export function PaidConfirm({ pending }: { pending: PendingPaid }) {
  const { offer, answer } = pending;
  const yesRef = useRef<HTMLButtonElement>(null);
  const paid = settingsStore.get().paid;
  const warnAt = paid.warnAt ?? DEFAULT_WARN_AT;
  const spent = paid.monthlyCapUsd - offer.remainingUsd;
  const impact = replyImpact(spent, offer.maxUsd, paid.monthlyCapUsd, warnAt);

  useEffect(() => {
    yesRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && answer(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [answer]);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4 backdrop-blur-sm">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="paid-title"
        aria-describedby="paid-desc"
        className="animate-rise w-full max-w-sm rounded-theme border-theme bg-surface p-6 shadow-theme"
      >
        <p className="text-xs font-semibold uppercase tracking-wider text-warn">No free model available right now</p>
        <h2 id="paid-title" className="mt-2 font-display text-xl font-bold">
          Use {modelLabel(offer.provider, offer.model)} for this reply?
        </h2>
        <div id="paid-desc" className="mt-3 space-y-1 text-sm text-muted">
          <p>
            About <strong className="text-text">{formatUsd(offer.estimatedUsd)}</strong> (at most {formatUsd(offer.maxUsd)}), paid from
            your own API credits.
          </p>
          <p>{formatUsd(offer.remainingUsd)} left of this month&apos;s cap.</p>
        </div>
        {impact !== "ok" && (
          <p role="note" className={`mt-3 rounded-[calc(var(--radius)-6px)] bg-surface-2 px-3 py-2 text-xs font-medium ${impact === "reached" ? "text-danger" : "text-warn"}`}>
            {impact === "reached"
              ? "▲ This reply could use up almost all of what's left this month."
              : `▲ This reply could take you past ${Math.round(warnAt * 100)}% of your monthly cap.`}
          </p>
        )}
        <div className="mt-6 flex gap-2">
          <button
            onClick={() => answer(false)}
            className="flex-1 rounded-[calc(var(--radius)-4px)] border-theme bg-surface-2 px-4 py-2.5 text-sm font-medium transition hover:brightness-95"
          >
            Not now
          </button>
          <button
            ref={yesRef}
            onClick={() => answer(true)}
            className="flex-1 rounded-[calc(var(--radius)-4px)] border-theme bg-accent px-4 py-2.5 text-sm font-semibold text-on-accent shadow-glow transition hover:brightness-110"
          >
            Use it
          </button>
        </div>
      </div>
    </div>
  );
}
