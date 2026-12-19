"use client";
/**
 * "Try first" button next to Compare: the student picks which of their models
 * SynqAI tries first, and can nudge the rest up or down. It edits the same
 * order as Settings → Models; the router falls back down this list.
 */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useCatalog, useUnavailable } from "@/lib/client/actions";
import { modelLabel } from "@/lib/client/labels";
import { keysStore, settingsStore, useStore } from "@/lib/client/store";
import { completeOrder, moveModel, moveToFront } from "@/lib/router/order";
import type { ModelRef } from "@/lib/router/router";

const key = (r: ModelRef) => `${r.provider}/${r.model}`;

export function OrderPicker({ disabled }: { disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const settings = useStore(settingsStore);
  const keys = useStore(keysStore);
  const catalog = useCatalog();
  const unavailable = useUnavailable(catalog);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const order = completeOrder(settings.order, catalog);
  const lane = (r: ModelRef) => catalog.find((p) => p.id === r.provider)?.lane;
  const switchedOff = new Set(settings.disabled);
  // Only models this student can actually use: a key, available for it, not switched off,
  // and paid ones only when the paid lane is on.
  const usable = order.filter(
    (r) =>
      keys[r.provider] &&
      !unavailable.has(key(r)) &&
      !switchedOff.has(key(r)) &&
      (lane(r) === "free" || settings.paid?.enabled),
  );
  const setOrder = (next: ModelRef[]) => settingsStore.set((s) => ({ ...s, order: next }));
  const locked = settings.mode.type === "locked" ? settings.mode : null;
  const first = usable[0];

  if (usable.length < 2) return null;

  return (
    <div ref={rootRef} className="shrink-0">
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        title="Choose which model SynqAI tries first"
        className="inline-flex max-w-[15rem] items-center gap-1.5 rounded-full border-theme bg-surface px-3 py-1 text-xs font-semibold text-muted transition hover:text-text disabled:opacity-50"
      >
        <svg viewBox="0 0 20 20" className="size-3.5 shrink-0" aria-hidden="true">
          <path d="M8 5h9M8 10h9M8 15h9M3.5 4v3M3 7h1.2M2.8 13.2c.4-.6 1.8-.6 1.8.3 0 .8-1.8 1.3-1.8 2h1.9" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className="truncate">
          {locked ? "Order" : <>First: <span className="font-medium text-text">{modelLabel(first.provider, first.model)}</span></>}
        </span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Model order"
          className="animate-rise absolute bottom-full left-0 z-30 mb-2 w-[min(22rem,calc(100vw-2rem))] rounded-theme border-theme bg-surface p-2 text-sm shadow-theme"
        >
          <p className="px-2 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wider text-muted">Try models in this order</p>
          <p className="px-2 pb-2 text-xs leading-relaxed text-muted">
            Click a model to try it first. If its free quota runs out, SynqAI moves down the list.
          </p>

          {locked && (
            <div className="mx-1 mb-2 rounded-lg bg-surface-2 px-3 py-2 text-xs leading-relaxed">
              Right now every question goes to <span className="font-medium">{modelLabel(locked.provider, locked.model)}</span>, chosen at the top, so this order isn&apos;t used.{" "}
              <button type="button" onClick={() => settingsStore.set((s) => ({ ...s, mode: { type: "auto" } }))} className="font-medium text-accent underline underline-offset-4">
                Switch to Auto
              </button>
            </div>
          )}

          <ol className="max-h-[50vh] overflow-y-auto">
            {usable.map((r, i) => {
              const sameLane = usable.filter((u) => lane(u) === lane(r));
              const at = sameLane.indexOf(r);
              const showPaidLabel = lane(r) === "paid" && (i === 0 || lane(usable[i - 1]) !== "paid");
              return (
                <li key={key(r)}>
                  {showPaidLabel && <p className="px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted">Paid, after every free model</p>}
                  <div className="flex items-center gap-1 rounded-lg hover:bg-surface-2">
                    <button
                      type="button"
                      onClick={() => setOrder(moveToFront(order, r, catalog))}
                      aria-label={`Try ${modelLabel(r.provider, r.model)} first`}
                      className="flex min-w-0 flex-1 items-center gap-2.5 px-2 py-2 text-left"
                    >
                      <span className={`grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-semibold ${i === 0 ? "bg-accent text-on-accent" : "bg-surface-2 text-muted"}`}>
                        {i + 1}
                      </span>
                      <span className="truncate">{modelLabel(r.provider, r.model)}</span>
                      {i === 0 && <span className="ml-auto shrink-0 text-[11px] font-medium text-accent">First</span>}
                    </button>
                    <Arrow label={`Move ${modelLabel(r.provider, r.model)} up`} up disabled={at === 0} onClick={() => setOrder(moveBefore(order, r, sameLane[at - 1], catalog))} />
                    <Arrow label={`Move ${modelLabel(r.provider, r.model)} down`} disabled={at === sameLane.length - 1} onClick={() => setOrder(moveBefore(order, sameLane[at + 1], r, catalog))} />
                  </div>
                </li>
              );
            })}
          </ol>
          <Link href="/settings#models" className="mt-1 block px-2 py-1.5 text-xs font-medium text-accent hover:underline" onClick={() => setOpen(false)}>
            All models and switching them off, in Settings
          </Link>
        </div>
      )}
    </div>
  );
}

/**
 * Moves `ref` just above `target` in the full order. Models without a key sit
 * between them in the full list, so one step in this short list can be
 * several steps in the full one.
 */
function moveBefore(order: ModelRef[], ref: ModelRef, target: ModelRef | undefined, catalog: Parameters<typeof moveModel>[3]): ModelRef[] {
  if (!target) return order;
  let next = order;
  const indexOf = (o: ModelRef[], x: ModelRef) => o.findIndex((r) => key(r) === key(x));
  for (let guard = 0; guard < order.length && indexOf(next, ref) > indexOf(next, target); guard++) {
    next = moveModel(next, ref, -1, catalog);
  }
  return next;
}

function Arrow({ label, up, disabled, onClick }: { label: string; up?: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-7 shrink-0 place-items-center rounded-md text-muted transition enabled:hover:bg-surface enabled:hover:text-text disabled:opacity-30"
    >
      <svg viewBox="0 0 20 20" className={`size-3.5 ${up ? "" : "rotate-180"}`} aria-hidden="true">
        <path d="M5 12l5-5 5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}
