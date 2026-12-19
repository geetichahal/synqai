"use client";
/**
 * A compare reply: each model's answer side by side (tabs on a phone), with a
 * button to choose the one the conversation continues with.
 */
import { Check, Columns2, Timer } from "lucide-react";
import { useState } from "react";
import { SyncNodes } from "@/components/SyncNodes";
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
        <Columns2 className="size-3.5 text-accent" aria-hidden="true" />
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
              i === shown ? "border-accent/40 bg-surface text-text shadow-theme-sm" : "text-muted"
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
      className={`flex min-w-0 flex-col rounded-theme-lg border bg-surface shadow-theme-sm transition ${chosen ? "border-accent/50 ring-1 ring-accent/20" : "border-line"} ${className}`}
    >
      <header className="flex items-center gap-2.5 border-b-[length:var(--border-width)] border-grid px-4 py-2.5">
        <span className="size-2.5 shrink-0 rounded-full" style={{ background: `var(--series-${a.provider})` }} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{modelLabel(a.provider, a.model)}</p>
          <p className="truncate text-[11px] text-muted">{providerName(a.provider)}</p>
        </div>
        {chosen && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-on-accent">
            <Check className="size-3" aria-hidden="true" />
            In chat
          </span>
        )}
        {a.status === "streaming" && (
          <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-muted">
            <SyncNodes state="processing" className="size-4" />
            Writing…
          </span>
        )}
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
          {a.ms !== undefined && (
            <span className="inline-flex items-center gap-1">
              <Timer className="size-3.5" aria-hidden="true" />
              {(a.ms / 1000).toFixed(1)} s
            </span>
          )}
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
              className="ml-auto rounded-lg border-theme bg-surface px-3 py-1.5 font-semibold text-text shadow-theme-sm transition hover:border-accent/40 hover:text-accent"
            >
              Continue with this one
            </button>
          )}
        </footer>
      )}
    </article>
  );
}
