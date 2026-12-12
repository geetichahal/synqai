"use client";
/**
 * Keys and paid-lane settings. A first version: Step 6 adds a guided
 * onboarding, a "test key" button and model checks.
 */
import { useEffect, useRef } from "react";
import { formatUsd } from "@/lib/client/labels";
import { keysStore, settingsStore, spendStore, useStore } from "@/lib/client/store";
import { useNow } from "@/lib/client/use-now";
import { CATALOG } from "@/lib/providers/catalog";
import { SpendTracker } from "@/lib/router/cost";

export function SettingsPanel({ onClose }: { onClose: () => void }) {
  const keys = useStore(keysStore);
  const settings = useStore(settingsStore);
  const spendState = useStore(spendStore);
  const now = useNow();
  const spent = new SpendTracker({ state: spendState ?? undefined, now: () => now }).spentThisMonth();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const setKey = (id: string, value: string) =>
    keysStore.set((k) => {
      const next = { ...k };
      if (value.trim()) next[id as keyof typeof k] = value.trim();
      else delete next[id as keyof typeof k];
      return next;
    });

  const paid = settings.paid;
  const setPaid = (change: Partial<typeof paid>) => settingsStore.set((s) => ({ ...s, paid: { ...s.paid, ...change } }));

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/40 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        className="animate-rise flex h-full w-full max-w-md flex-col border-l-[length:var(--border-width)] border-line bg-surface shadow-theme"
      >
        <header className="flex items-center justify-between border-b-[length:var(--border-width)] border-line px-5 py-4">
          <h2 id="settings-title" className="font-display text-lg font-bold">
            Settings
          </h2>
          <button ref={closeRef} onClick={onClose} aria-label="Close settings" className="rounded-full p-1.5 text-muted transition hover:bg-surface-2 hover:text-text">
            <svg viewBox="0 0 20 20" className="size-5" aria-hidden="true">
              <path d="M5 5l10 10M15 5L5 15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        </header>

        <div className="flex-1 space-y-8 overflow-y-auto px-5 py-5">
          <section>
            <h3 className="font-display font-semibold">API keys</h3>
            <p className="mt-1 text-sm text-muted">
              Keys are saved only in this browser. Each request goes straight through to the provider; nothing is stored on our
              server.
            </p>
            {(["free", "paid"] as const).map((lane) => (
              <div key={lane} className="mt-4 space-y-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">{lane === "free" ? "Free" : "Paid (optional)"}</p>
                {CATALOG.filter((p) => p.lane === lane).map((p) => (
                  <div key={p.id}>
                    <div className="flex items-baseline justify-between">
                      <label htmlFor={`key-${p.id}`} className="text-sm font-medium">
                        {p.name}
                        {keys[p.id] && <span className="ml-2 text-xs text-ok">● saved</span>}
                      </label>
                      <a href={p.keyUrl} target="_blank" rel="noreferrer" className="text-xs text-accent hover:underline">
                        Get a key ↗
                      </a>
                    </div>
                    <input
                      id={`key-${p.id}`}
                      type="password"
                      autoComplete="off"
                      spellCheck={false}
                      defaultValue={keys[p.id] ?? ""}
                      onBlur={(e) => setKey(p.id, e.target.value)}
                      placeholder="Paste key"
                      className="mt-1 w-full rounded-[calc(var(--radius)-6px)] border-theme bg-surface-2 px-3 py-2 font-mono text-sm outline-none transition focus:shadow-glow"
                    />
                  </div>
                ))}
              </div>
            ))}
          </section>

          <section>
            <h3 className="font-display font-semibold">Paid lane</h3>
            <p className="mt-1 text-sm text-muted">Used only when every free model is out, and never past your monthly cap.</p>
            <label className="mt-4 flex items-center justify-between gap-4 text-sm">
              <span>Use paid models as a last resort</span>
              <input type="checkbox" checked={paid.enabled} onChange={(e) => setPaid({ enabled: e.target.checked })} className="size-5 accent-[var(--accent)]" />
            </label>
            <label className="mt-3 flex items-center justify-between gap-4 text-sm">
              <span>Monthly cap (USD)</span>
              <input
                type="number"
                min={0}
                step={0.5}
                value={paid.monthlyCapUsd}
                onChange={(e) => setPaid({ monthlyCapUsd: Math.max(0, Number(e.target.value) || 0) })}
                className="w-24 rounded-[calc(var(--radius)-6px)] border-theme bg-surface-2 px-2 py-1 text-right outline-none focus:shadow-glow"
              />
            </label>
            <label className="mt-3 flex items-center justify-between gap-4 text-sm">
              <span>Before each paid reply</span>
              <select
                value={paid.approval}
                onChange={(e) => setPaid({ approval: e.target.value as "ask" | "auto" })}
                className="rounded-[calc(var(--radius)-6px)] border-theme bg-surface-2 px-2 py-1 outline-none"
              >
                <option value="ask">Ask me</option>
                <option value="auto">Don&apos;t ask (stay under cap)</option>
              </select>
            </label>
            <p className="mt-4 text-sm text-muted">
              Spent this month: <strong className="text-text">{formatUsd(spent)}</strong> of {formatUsd(paid.monthlyCapUsd)}
            </p>
          </section>
        </div>
      </aside>
    </div>
  );
}
