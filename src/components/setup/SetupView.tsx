"use client";
import { ArrowRight, ChevronDown, KeyRound } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PageHeader, PageShell } from "@/components/ui";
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
        <PageHeader
          icon={KeyRound}
          title="API keys"
          description="Each provider gives a free allowance to anyone with an account. Add one key to start; add more and SynqAI can keep going when one runs out. Your keys are saved to your account, encrypted, and only sent to the provider they belong to."
        />

        <div className="flex flex-wrap items-center gap-4 rounded-theme-lg border-theme bg-surface p-4 shadow-theme-sm sm:p-5">
          <div className="min-w-0 flex-1">
            <p className="text-sm">
              <strong className="font-display text-lg">{working}</strong> of {FREE.length} free providers working
              {working === 0 && <span className="text-muted"> · Gemini or Groq is the quickest start</span>}
            </p>
            <div className="mt-2 flex gap-1" aria-hidden="true">
              {FREE.map((p) => (
                <span
                  key={p.id}
                  title={p.name}
                  className={`h-1.5 flex-1 rounded-full transition-colors duration-500 ${checks[p.id]?.ok ? "bg-ok" : "bg-surface-3"}`}
                />
              ))}
            </div>
          </div>
          <Link
            href="/chat"
            aria-disabled={working === 0}
            className={`inline-flex h-10 items-center gap-2 rounded-lg px-4 text-sm font-semibold transition ${
              working > 0 ? "bg-accent text-on-accent shadow-theme-sm hover:bg-accent-hover" : "pointer-events-none border-theme bg-surface-2 text-muted"
            }`}
          >
            Start chatting
            <ArrowRight className="size-4" aria-hidden="true" />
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
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            Optional: paid models
            <ChevronDown className={`size-4 text-muted transition ${showPaid ? "rotate-180" : ""}`} aria-hidden="true" />
          </h2>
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
