"use client";
import Link from "next/link";
import { useState } from "react";
import { PageShell } from "@/components/ui";
import { checksStore, useStore } from "@/lib/client/store";
import { CATALOG } from "@/lib/providers/catalog";
import { GUIDES } from "@/lib/providers/guide";
import { KeyCard } from "./KeyCard";

// Recommended (easiest, most generous) providers first.
const FREE = CATALOG.filter((p) => p.lane === "free").sort(
  (a, b) => Number(!!GUIDES.find((g) => g.id === b.id)?.recommended) - Number(!!GUIDES.find((g) => g.id === a.id)?.recommended),
);
const PAID = CATALOG.filter((p) => p.lane === "paid");

export function SetupView() {
  const checks = useStore(checksStore);
  const [showPaid, setShowPaid] = useState(false);
  const working = FREE.filter((p) => checks[p.id]?.ok).length;

  return (
    <PageShell>
      <div className="animate-rise">
        <p className="text-sm font-semibold uppercase tracking-wider text-accent">Setup</p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight sm:text-4xl">Add your free AI keys</h1>
        <p className="mt-3 max-w-xl text-muted">
          Each provider gives students a free allowance. Add one key to start; add more and SynqAI can keep going when one runs out.
          Your keys are saved to your account, encrypted, and only sent to the provider they belong to.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-4 rounded-theme border-theme bg-surface p-4 shadow-theme">
          <div className="flex gap-1.5" aria-hidden="true">
            {FREE.map((p) => (
              <span key={p.id} className={`h-2 w-6 rounded-full transition ${checks[p.id]?.ok ? "bg-ok" : "bg-surface-2"}`} />
            ))}
          </div>
          <p className="flex-1 text-sm">
            <strong>{working}</strong> of {FREE.length} free providers working
            {working === 0 && <span className="text-muted"> · Gemini or Groq is the quickest start</span>}
          </p>
          <Link
            href="/chat"
            aria-disabled={working === 0}
            className={`rounded-full border-theme px-5 py-2 text-sm font-semibold transition ${
              working > 0 ? "bg-accent text-on-accent shadow-glow hover:scale-105" : "pointer-events-none bg-surface-2 text-muted"
            }`}
          >
            Start chatting →
          </Link>
        </div>
      </div>

      <div className="mt-8 space-y-3">
        {FREE.map((p, i) => (
          <KeyCard key={p.id} provider={p} defaultOpen={i === 0 && !checks[p.id]?.ok} />
        ))}
      </div>

      <div className="mt-10">
        <button type="button" onClick={() => setShowPaid((s) => !s)} aria-expanded={showPaid} className="text-left">
          <h2 className="font-display text-lg font-bold">Optional: paid models {showPaid ? "▾" : "▸"}</h2>
          <p className="mt-1 text-sm text-muted">
            If you already have API credits, SynqAI can use Claude or GPT as a last resort when every free model is out. It asks first
            and never goes over the monthly cap you set in Settings.
          </p>
        </button>
        {showPaid && (
          <div className="mt-4 space-y-3">
            {PAID.map((p) => (
              <KeyCard key={p.id} provider={p} />
            ))}
          </div>
        )}
      </div>
    </PageShell>
  );
}
