"use client";
/**
 * A compare reply: each model's answer side by side (tabs on a phone), with a
 * button to choose the one the conversation continues with.
 */
import { useState } from "react";
import { formatWait, modelLabel, providerName } from "@/lib/client/labels";
import type { CompareAnswer, UiMessage } from "@/lib/client/store";
import { Markdown } from "./Markdown";
import { MemoryUsed } from "./MemoryUsed";
import { RateButtons } from "./RateButtons";

const COLS = { 2: "md:grid-cols-2", 3: "md:grid-cols-3" } as const;

export function CompareView({
  message,
  now,
  onChoose,
  onRate,
}: {
  message: UiMessage;
  now: number;
  onChoose: (index: number) => void;
  onRate: (index: number, value: 1 | -1) => void;
}) {
  const answers = message.compare!;
  const [tab, setTab] = useState<number | null>(null);
  const shown = tab ?? message.chosen ?? 0;
  const streaming = message.meta?.status === "streaming";

  return (
    // Wider than the chat column on large screens, so 3 answers have room.
    <section className="animate-rise relative left-1/2 w-[min(100vw-2rem,76rem)] -translate-x-1/2" aria-label="Compared answers">
      <p className="mb-2 flex flex-wrap items-center gap-x-2 text-xs text-muted">
        <svg viewBox="0 0 20 20" className="size-3.5 text-accent-2" aria-hidden="true">
          <path d="M7 4v12M13 4v12M3 8l4-4 4 4M9 12l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Compared {answers.length} models
        {!streaming && message.chosen !== undefined && <span>· the chat continues with the one marked ✓</span>}
        {message.meta?.memory && <MemoryUsed memory={message.meta.memory} />}
      </p>

      {/* Phone: one answer at a time */}
      <div role="tablist" aria-label="Answers" className="mb-2 flex gap-1 overflow-x-auto md:hidden">
        {answers.map((a, i) => (
          <button
            key={i}
            role="tab"
            aria-selected={i === shown}
            onClick={() => setTab(i)}
            className={`shrink-0 rounded-full border-theme px-3 py-1 text-xs font-medium transition ${
              i === shown ? "bg-surface text-text shadow-theme" : "text-muted"
            }`}
          >
            {message.chosen === i && "✓ "}
            {modelLabel(a.provider, a.model).replace(/ \(.*\)$/, "")}
          </button>
        ))}
      </div>

      <div className={`grid gap-3 ${COLS[answers.length as 2 | 3] ?? ""}`}>
        {answers.map((a, i) => (
          <AnswerCard
            key={i}
            answer={a}
            now={now}
            chosen={message.chosen === i}
            canChoose={!streaming && a.status === "done" && message.chosen !== i}
            onChoose={() => onChoose(i)}
            onRate={streaming ? undefined : (v) => onRate(i, v)}
            className={i === shown ? "" : "hidden md:flex"}
          />
        ))}
      </div>
    </section>
  );
}

function AnswerCard({
  answer: a,
  now,
  chosen,
  canChoose,
  onChoose,
  onRate,
  className,
}: {
  answer: CompareAnswer;
  now: number;
  chosen: boolean;
  canChoose: boolean;
  onChoose: () => void;
  onRate?: (value: 1 | -1) => void;
  className: string;
}) {
  const tokens = a.usage ? a.usage.inputTokens + a.usage.outputTokens : undefined;
  return (
    <article
      className={`flex min-w-0 flex-col rounded-theme border-theme bg-surface shadow-theme transition ${chosen ? "shadow-glow" : ""} ${className}`}
    >
      <header className="flex items-start gap-2 border-b-[length:var(--border-width)] border-grid px-4 py-2.5">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{modelLabel(a.provider, a.model)}</p>
          <p className="truncate text-[11px] text-muted">{providerName(a.provider)}</p>
        </div>
        {chosen && <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-on-accent">✓ In chat</span>}
        {a.status === "streaming" && <span className="shrink-0 text-[11px] text-muted">Writing…</span>}
      </header>

      <div className="flex-1 px-4 py-3 md:max-h-[34rem] md:overflow-y-auto">
        {a.content ? (
          <Markdown text={a.content} streaming={a.status === "streaming"} />
        ) : a.status === "streaming" ? (
          <p className="caret text-muted" aria-label="Writing" />
        ) : null}
        {a.status === "error" && (
          <div role="alert" className="text-sm">
            <p className="font-medium text-danger">{a.error}</p>
            {a.retryAt && a.retryAt > now && <p className="mt-1 text-muted">Free again {formatWait(a.retryAt - now)}.</p>}
          </div>
        )}
        {a.status === "stopped" && <p className="mt-2 text-xs text-muted">Stopped.</p>}
      </div>

      {(a.status === "done" || canChoose) && (
        <footer className="flex flex-wrap items-center gap-2 border-t-[length:var(--border-width)] border-grid px-4 py-2.5 text-[11px] text-muted">
          {a.ms !== undefined && <span>{(a.ms / 1000).toFixed(1)} s</span>}
          {tokens !== undefined && (
            <span title={a.usageEstimated ? "Estimated; the provider did not report token counts" : undefined}>
              · {a.usageEstimated ? "~" : ""}
              {tokens.toLocaleString()} tokens
            </span>
          )}
          {onRate && a.status === "done" && (
            <RateButtons rating={a.rating} model={modelLabel(a.provider, a.model)} onRate={onRate} />
          )}
          {canChoose && (
            <button
              type="button"
              onClick={onChoose}
              className="ml-auto rounded-full border-theme bg-surface-2 px-3 py-1 font-semibold text-text transition hover:shadow-glow"
            >
              Continue with this one
            </button>
          )}
        </footer>
      )}
    </article>
  );
}
