"use client";
/** Compare mode switch and model chips, above the message box. */
import Link from "next/link";
import { useMemo } from "react";
import { useCatalog, useUnavailable } from "@/lib/client/actions";
import { modelLabel } from "@/lib/client/labels";
import { keysStore, quotaStore, settingsStore, useStore } from "@/lib/client/store";
import { useNow } from "@/lib/client/use-now";
import { QuotaTracker } from "@/lib/quota/tracker";
import { comparableModels, MAX_COMPARE, MIN_COMPARE, pickCompareModels, togglePick } from "@/lib/router/compare";
import { completeOrder } from "@/lib/router/order";
import type { ModelRef } from "@/lib/router/router";

/** Whether compare mode is on, the models it would use, and the models it could use. */
export function useCompare(): { on: boolean; picks: ModelRef[]; usable: ModelRef[] } {
  const settings = useStore(settingsStore);
  const keys = useStore(keysStore);
  const quota = useStore(quotaStore);
  const now = useNow();
  const catalog = useCatalog();
  const unavailable = useUnavailable(catalog);

  return useMemo(() => {
    const tracker = new QuotaTracker({ state: quota ?? undefined, now: () => now, catalog });
    const disabled = new Set([...settings.disabled, ...unavailable]);
    const usable = comparableModels(completeOrder(settings.order, catalog), keys, tracker, disabled, catalog);
    const picks = pickCompareModels(settings.compare?.models, usable);
    return { on: settings.compare?.on ?? false, picks, usable };
  }, [settings, keys, quota, now, catalog, unavailable]);
}

const short = (r: ModelRef) => modelLabel(r.provider, r.model);
const same = (a: ModelRef, b: ModelRef) => a.provider === b.provider && a.model === b.model;

export function ComparePicker({ disabled }: { disabled: boolean }) {
  const { on, picks, usable } = useCompare();
  const save = (next: { on: boolean; models: ModelRef[] }) => settingsStore.set((s) => ({ ...s, compare: next }));
  const enough = usable.length >= MIN_COMPARE;

  return (
    <div
      className={`mb-2 flex items-center gap-1.5 text-xs ${
        on ? "overflow-x-auto rounded-full border-theme bg-surface p-1 shadow-theme [scrollbar-width:none] sm:flex-wrap sm:rounded-theme" : ""
      }`}
    >
      <button
        type="button"
        aria-pressed={on}
        disabled={disabled}
        onClick={() => save({ on: !on, models: picks })}
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border-theme px-3 py-1 font-semibold transition disabled:opacity-50 ${
          on ? "bg-accent text-on-accent shadow-glow" : "bg-surface text-muted hover:text-text"
        }`}
      >
        <svg viewBox="0 0 20 20" className="size-3.5" aria-hidden="true">
          <path d="M7 4v12M13 4v12M3 8l4-4 4 4M9 12l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Compare
      </button>

      {on &&
        (enough ? (
          <>
            {usable.map((r) => {
              const picked = picks.some((p) => same(p, r));
              const full = !picked && picks.length >= MAX_COMPARE;
              return (
                <button
                  key={`${r.provider}/${r.model}`}
                  type="button"
                  aria-pressed={picked}
                  disabled={disabled || full}
                  onClick={() => save({ on, models: togglePick(picks, r) })}
                  title={full ? `Up to ${MAX_COMPARE} models` : undefined}
                  className={`shrink-0 whitespace-nowrap rounded-full border-theme px-2.5 py-1 transition disabled:opacity-50 ${
                    picked ? "bg-surface-2 font-semibold text-text" : "bg-surface text-muted enabled:hover:text-text"
                  }`}
                >
                  {picked && "✓ "}
                  {short(r)}
                </button>
              );
            })}
            <span className="shrink-0 whitespace-nowrap px-1.5 text-[11px] text-muted">
              Uses free quota on {picks.length} models per question
            </span>
          </>
        ) : (
          <span className="shrink-0 whitespace-nowrap px-1.5 text-muted">
            Compare needs {MIN_COMPARE} free models that can answer now.{" "}
            <Link href="/setup" className="font-medium text-accent underline underline-offset-4">
              Add another key
            </Link>
          </span>
        ))}
    </div>
  );
}
