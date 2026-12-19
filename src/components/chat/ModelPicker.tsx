"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { SyncMark } from "@/components/Logo";
import { formatWait, modelLabel } from "@/lib/client/labels";
import { keysStore, quotaStore, settingsStore, useStore } from "@/lib/client/store";
import { useCatalog, useUnavailable } from "@/lib/client/actions";
import { useNow } from "@/lib/client/use-now";
import { QuotaTracker, type ModelStatus } from "@/lib/quota/tracker";

type Dot = { color: string; text: string };

function describe(status: ModelStatus | null, hasKey: boolean, now: number): Dot {
  if (!hasKey) return { color: "bg-line", text: "No key" };
  if (!status) return { color: "bg-ok", text: "Ready" };
  switch (status.state) {
    case "ready":
      return { color: "bg-ok", text: "Ready" };
    case "low":
      return { color: "bg-warn", text: `${Math.round(status.fractionUsed * 100)}% used` };
    case "predicted_out":
    case "cooling_down":
      return { color: "bg-danger", text: status.availableAt ? `Back ${formatWait(status.availableAt - now)}` : "Resting" };
    case "too_large":
      return { color: "bg-warn", text: "Too small for this chat" };
    case "key_invalid":
      return { color: "bg-danger", text: "Key rejected" };
  }
}

export function ModelPicker({ disabled }: { disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const settings = useStore(settingsStore);
  const keys = useStore(keysStore);
  const quota = useStore(quotaStore);
  const now = useNow();
  const catalog = useCatalog();
  const unavailable = useUnavailable(catalog);

  const tracker = useMemo(() => new QuotaTracker({ state: quota ?? undefined, now: () => now, catalog }), [quota, now, catalog]);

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

  const mode = settings.mode;
  const current = mode.type === "auto" ? "Auto" : modelLabel(mode.provider, mode.model);

  const choose = (next: typeof mode) => {
    settingsStore.set((s) => ({ ...s, mode: next }));
    setOpen(false);
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 rounded-full border-theme bg-surface px-3 py-1.5 text-sm font-medium shadow-theme transition hover:border-accent/40 disabled:opacity-60"
      >
        {mode.type === "auto" ? <SyncMark className="size-4" /> : <span className="size-2 rounded-full bg-accent" />}
        <span className="max-w-[7rem] truncate sm:max-w-[11rem]">{current}</span>
        <svg viewBox="0 0 20 20" className={`size-4 text-muted transition ${open ? "rotate-180" : ""}`} aria-hidden="true">
          <path d="M5 8l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Model"
          className="animate-rise absolute left-1/2 z-30 mt-2 max-h-[70vh] w-[min(22rem,92vw)] -translate-x-1/2 overflow-y-auto rounded-theme border-theme bg-surface p-2 shadow-theme"
        >
          <Option
            selected={mode.type === "auto"}
            onClick={() => choose({ type: "auto" })}
            title="Auto"
            subtitle="Best free model available, switches when one runs out"
            leading={<SyncMark className="size-5" />}
          />
          {(["free", "paid"] as const).map((lane) => (
            <div key={lane} className="mt-2">
              <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
                {lane === "free" ? "Free models" : "Paid (your own credits)"}
              </p>
              {catalog.filter((p) => p.lane === lane).flatMap((p) =>
                p.models.map((m) => {
                  const missing = unavailable.has(`${p.id}/${m.id}`);
                  const hasKey = Boolean(keys[p.id]) && !missing;
                  const dot = missing
                    ? { color: "bg-line", text: "Not available for your key" }
                    : describe(hasKey ? tracker.status(p.id, m.id) : null, hasKey, now);
                  const selected = mode.type === "locked" && mode.provider === p.id && mode.model === m.id;
                  return (
                    <Option
                      key={`${p.id}/${m.id}`}
                      selected={selected}
                      disabled={!hasKey}
                      onClick={() => choose({ type: "locked", provider: p.id, model: m.id })}
                      title={m.label}
                      subtitle={`${p.name} · ${dot.text}`}
                      leading={<span className={`mx-1.5 size-2.5 rounded-full ${dot.color}`} />}
                    />
                  );
                }),
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Option(props: {
  selected: boolean;
  disabled?: boolean;
  onClick: () => void;
  title: string;
  subtitle: string;
  leading: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={props.selected}
      disabled={props.disabled}
      onClick={props.onClick}
      className={`flex w-full items-center gap-3 rounded-[calc(var(--radius)-6px)] px-3 py-2 text-left transition disabled:cursor-not-allowed disabled:opacity-45 ${
        props.selected ? "bg-surface-2" : "hover:bg-surface-2"
      }`}
    >
      {props.leading}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{props.title}</span>
        <span className="block truncate text-xs text-muted">{props.subtitle}</span>
      </span>
      {props.selected && (
        <svg viewBox="0 0 20 20" className="size-4 text-accent" aria-hidden="true">
          <path d="M4 10.5l4 4 8-9" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </button>
  );
}
