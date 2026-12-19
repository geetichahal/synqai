"use client";
/** "Your free quota, added up": pick the free keys you'd get, see the daily total. */
import { useState } from "react";
import { CATALOG } from "@/lib/providers/catalog";
import type { ProviderId } from "@/lib/providers/types";
import { addUp, freeAllowances } from "@/lib/landing/landing";

const ALLOWANCES = freeAllowances(CATALOG);
const DEFAULT: ProviderId[] = ["gemini", "groq", "cerebras"];
const num = new Intl.NumberFormat("en");

export function QuotaCalculator() {
  const [picked, setPicked] = useState(() => new Set<ProviderId>(DEFAULT));
  const total = addUp(ALLOWANCES, picked);

  const toggle = (id: ProviderId) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="grid gap-8 rounded-theme-lg border-theme bg-surface p-5 shadow-theme-sm sm:p-8 md:grid-cols-[1.2fr_1fr] md:items-center">
      <fieldset>
        <legend className="text-sm font-medium text-muted">Free keys you&apos;d add</legend>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {ALLOWANCES.map((a) => {
            const on = picked.has(a.id);
            return (
              <label
                key={a.id}
                className={`flex cursor-pointer items-start gap-3 rounded-theme border p-3 transition has-[:focus-visible]:shadow-glow ${
                  on ? "border-accent/40 bg-accent-soft" : "border-line hover:border-line-strong"
                }`}
              >
                <input type="checkbox" checked={on} onChange={() => toggle(a.id)} className="mt-0.5 size-4 accent-[var(--accent)]" />
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 text-sm font-semibold">
                    <span className="size-2 shrink-0 rounded-full" style={{ background: `var(--series-${a.id})` }} aria-hidden="true" />
                    {a.name}
                  </span>
                  <span className="block text-xs text-muted">
                    {a.requestsPerDay !== undefined
                      ? `${num.format(a.requestsPerDay)} requests a day`
                      : `${a.requestsPerMinute ?? "?"} a minute, no daily cap listed`}
                    {a.models > 1 ? ` · ${a.models} models` : ""}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="text-center md:text-left" aria-live="polite">
        <p className="text-sm font-medium text-muted">Free requests a day, added up</p>
        <p className="mt-1 font-display text-6xl font-semibold tracking-tight">
          {total.uncapped.length > 0 && total.requestsPerDay > 0 ? "≥ " : ""}
          <span className="text-accent">
            {total.requestsPerDay === 0 && total.uncapped.length > 0 ? "Lots" : num.format(total.requestsPerDay)}
          </span>
        </p>
        <ShareBar picked={ALLOWANCES.filter((a) => picked.has(a.id) && a.requestsPerDay)} />
        <p className="mt-3 text-sm text-muted">
          across {total.models} {total.models === 1 ? "model" : "models"}
          {total.uncapped.length > 0 && `, plus ${total.uncapped.map((a) => a.name).join(" and ")} with per-minute limits only`}.
        </p>
        <p className="mt-4 text-xs leading-relaxed text-muted">
          Based on each provider&apos;s published free tier. Smaller, faster models allow the most requests, and the numbers change often, so
          SynqAI lets you edit every limit.
        </p>
      </div>
    </div>
  );
}

/** Each picked provider's share of the daily total, in its chart colour (names are in the list beside it). */
function ShareBar({ picked }: { picked: { id: ProviderId; name: string; requestsPerDay?: number }[] }) {
  const sum = picked.reduce((n, a) => n + (a.requestsPerDay ?? 0), 0);
  if (sum === 0) return null;
  return (
    <div className="mt-4 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-surface-2" role="img" aria-label={picked.map((a) => `${a.name}: ${num.format(a.requestsPerDay ?? 0)}`).join(", ")}>
      {picked.map((a) => (
        <span
          key={a.id}
          className="bar-ease h-full first:rounded-l-full last:rounded-r-full"
          style={{ width: `${((a.requestsPerDay ?? 0) / sum) * 100}%`, background: `var(--series-${a.id})` }}
          title={`${a.name}: ${num.format(a.requestsPerDay ?? 0)} a day`}
        />
      ))}
    </div>
  );
}
