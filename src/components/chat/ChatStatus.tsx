"use client";
/**
 * The chat header's live status: SynqAI's synchronized nodes plus words
 * ("Writing with Llama 3.3 70B", "Gemini ran out · handing over"), and a
 * chip with the real free quota left today. Everything is read from the
 * reply being written and the quota tracker; nothing is estimated for show.
 */
import { Gauge } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { SyncNodes, type SyncState } from "@/components/SyncNodes";
import { useCatalog, useUnavailable } from "@/lib/client/actions";
import { modelLabel, providerName } from "@/lib/client/labels";
import { keysStore, quotaStore, settingsStore, useStore, type UiMessage } from "@/lib/client/store";
import { useNow } from "@/lib/client/use-now";
import { buildBuckets, summarize } from "@/lib/quota/dashboard";
import { emptyState, QuotaTracker } from "@/lib/quota/tracker";
import { completeOrder } from "@/lib/router/order";

const compact = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });

/** How long "switching" and "answered" stay up before the status settles. */
const SWITCH_MS = 1800;
const DONE_MS = 2600;

type Transient = { kind: "switching" | "done" | "error"; text: string; key: string } | null;

/** The model Auto mode would try first right now (or the locked one). */
function useNextModel(now: number): string | null {
  const settings = useStore(settingsStore);
  const keys = useStore(keysStore);
  const quota = useStore(quotaStore);
  const catalog = useCatalog();
  const unavailable = useUnavailable(catalog);
  return useMemo(() => {
    if (settings.mode.type === "locked") return modelLabel(settings.mode.provider, settings.mode.model);
    const tracker = new QuotaTracker({ state: quota ?? undefined, now: () => now, catalog });
    const off = new Set(settings.disabled);
    const lane = (p: string) => catalog.find((c) => c.id === p)?.lane;
    const first = completeOrder(settings.order, catalog).find((r) => {
      const id = `${r.provider}/${r.model}`;
      if (!keys[r.provider] || unavailable.has(id) || off.has(id) || lane(r.provider) !== "free") return false;
      const state = tracker.status(r.provider, r.model).state;
      return state === "ready" || state === "low";
    });
    return first ? modelLabel(first.provider, first.model) : null;
  }, [settings, keys, quota, catalog, unavailable, now]);
}

export function ChatStatus({ live, last }: { live: UiMessage | null; last: UiMessage | undefined }) {
  const now = useNow();
  const next = useNextModel(now);
  const [transient, setTransient] = useState<Transient>(null);

  // Notice changes between renders: a new switch while writing, or an answer that just finished.
  const switches = live?.meta?.switches ?? [];
  const switchKey = live ? `${live.id}:${switches.length}` : "";
  const [seenSwitch, setSeenSwitch] = useState(switchKey);
  const [seenLive, setSeenLive] = useState(live?.id ?? null);
  if (switchKey !== seenSwitch) {
    setSeenSwitch(switchKey);
    const s = switches.at(-1);
    if (live && s && switches.length > 0) {
      const why = shortReason(s.reason);
      // A server or network hiccup may be retried on the same model, so don't promise a hand-over.
      setTransient({
        kind: "switching",
        text: `${providerName(s.provider)} ${why} · ${why === "didn't answer" ? "trying again" : "handing over"}`,
        key: switchKey,
      });
    }
  }
  if ((live?.id ?? null) !== seenLive) {
    setSeenLive(live?.id ?? null);
    if (!live && last?.role === "assistant" && last.meta) {
      if (last.meta.status === "done") {
        const who = last.compare
          ? `${last.compare.length} models`
          : last.meta.provider && last.meta.model
            ? modelLabel(last.meta.provider, last.meta.model)
            : "";
        setTransient({ kind: "done", text: who ? `Answered by ${who}` : "Answered", key: `done:${last.id}` });
      } else if (last.meta.status === "error") {
        setTransient({ kind: "error", text: "No model could answer", key: `error:${last.id}` });
      }
    }
  }
  useEffect(() => {
    if (!transient || transient.kind === "error") return;
    const id = window.setTimeout(() => setTransient(null), transient.kind === "switching" ? SWITCH_MS : DONE_MS);
    return () => window.clearTimeout(id);
  }, [transient]);

  let state: SyncState;
  let text: string;
  if (transient?.kind === "switching" && live) {
    state = "switching";
    text = transient.text;
  } else if (live) {
    state = "processing";
    const meta = live.meta;
    text = live.compare
      ? `Asking ${live.compare.length} models…`
      : meta?.remembering
        ? "Updating memory…"
        : meta?.provider && meta.model
          ? `Writing with ${modelLabel(meta.provider, meta.model)}`
          : "Choosing a model…";
  } else if (transient && transient.kind !== "switching") {
    state = transient.kind;
    text = transient.text;
  } else {
    state = next ? "idle" : "error";
    text = next ? `Ready · ${next}` : "No free model ready";
  }

  return (
    <span className="flex min-w-0 items-center gap-2 text-xs text-muted" role="status" aria-live="polite">
      <SyncNodes state={state} className="size-6 shrink-0" />
      <span key={text} className="animate-fade truncate max-sm:sr-only">
        {text}
      </span>
    </span>
  );
}

function shortReason(reason: string): string {
  const r = reason.toLowerCase();
  if (r.includes("rate") || r.includes("quota") || r.includes("limit")) return "ran out";
  if (r.includes("key")) return "key failed";
  return "didn't answer";
}

/** Free requests left today and models ready, from the quota tracker. Links to Usage. */
export function QuotaChip() {
  const now = useNow();
  const catalog = useCatalog();
  const unavailable = useUnavailable(catalog);
  const keys = useStore(keysStore);
  const quota = useStore(quotaStore);
  const settings = useStore(settingsStore);
  const summary = useMemo(() => {
    const skip = new Set([...settings.disabled, ...unavailable]);
    return summarize(buildBuckets(catalog, keys, quota ?? emptyState(), now, skip));
  }, [catalog, keys, quota, now, settings.disabled, unavailable]);
  if (now === 0 || summary.modelsTotal === 0) return null;
  const left = `${summary.requestsLeftIsLowerBound ? "≥ " : ""}${compact.format(summary.requestsLeftToday)}`;
  return (
    <Link
      href="/dashboard"
      title={`${summary.modelsReady} of ${summary.modelsTotal} free models ready · ${left} free requests left today`}
      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border-theme bg-surface px-2.5 text-xs text-muted shadow-theme-sm transition hover:border-line-strong hover:text-text"
    >
      <Gauge className="size-3.5 text-accent" aria-hidden="true" />
      <span className="font-medium text-text">
        {summary.modelsReady}/{summary.modelsTotal}
      </span>
      <span className="hidden sm:inline">ready</span>
      <span className="text-line-strong" aria-hidden="true">
        ·
      </span>
      <span className="font-medium text-text">{left}</span>
      <span className="hidden sm:inline">left today</span>
    </Link>
  );
}
