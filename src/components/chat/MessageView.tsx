"use client";
import { ArrowLeftRight, CircleAlert, Clock, RotateCcw, Scissors, Square } from "lucide-react";
import { SyncNodes } from "@/components/SyncNodes";
import { formatUsd, formatWait, modelLabel, providerName } from "@/lib/client/labels";
import type { UiMessage } from "@/lib/client/store";
import { CompareView } from "./CompareView";
import { CopyButton } from "./CopyButton";
import { Markdown } from "./Markdown";
import { FileChip } from "./FileChip";
import { MemoryUsed } from "./MemoryUsed";
import { RateButtons } from "./RateButtons";

export function MessageView({
  message,
  now,
  onChoose,
  onRate,
}: {
  message: UiMessage;
  now: number;
  onChoose: (index: number) => void;
  /** index: which compare answer; undefined for a normal reply. */
  onRate: (index: number | undefined, value: 1 | -1) => void;
}) {
  if (message.role === "user") {
    return (
      <div className="animate-rise flex flex-col items-end gap-1.5">
        {message.files?.length ? (
          <ul className="flex max-w-[85%] flex-wrap justify-end gap-1.5" aria-label="Attached files">
            {message.files.map((f, i) => (
              <li key={i} className="max-w-full">
                <FileChip name={f.name} file={f} />
              </li>
            ))}
          </ul>
        ) : null}
        <div
          className="max-w-[85%] whitespace-pre-wrap rounded-theme-lg rounded-br-sm border border-accent/10 px-4 py-2.5 text-[15px] leading-relaxed text-text"
          style={{ background: "var(--user-bubble)" }}
        >
          {message.content}
        </div>
      </div>
    );
  }

  if (message.compare) return <CompareView message={message} now={now} onChoose={onChoose} onRate={onRate} />;

  const meta = message.meta!;
  const streaming = meta.status === "streaming";
  const nodeState = meta.status === "error" ? "error" : streaming ? (meta.switches.length > 0 && !message.content ? "switching" : "processing") : "idle";

  return (
    <div className="animate-rise flex gap-3">
      <div className="mt-0.5 hidden sm:block">
        <span className="grid size-8 place-items-center rounded-lg border-theme bg-surface shadow-theme-sm">
          <SyncNodes state={nodeState} className="size-6" />
        </span>
      </div>
      <div className="min-w-0 flex-1">
        {/* Which model answered, and the models it switched away from */}
        <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          {meta.provider && meta.model ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border-theme bg-surface px-2 py-0.5 font-medium text-text">
              <span className={`size-1.5 rounded-full ${meta.lane === "paid" ? "bg-warn" : "bg-ok"}`} />
              {modelLabel(meta.provider, meta.model)}
              {meta.lane === "paid" && <span className="font-normal text-warn">paid</span>}
            </span>
          ) : streaming ? (
            <span className="animate-fade">{meta.remembering ? "Updating memory…" : "Choosing a model…"}</span>
          ) : null}
          {meta.memory && <MemoryUsed memory={meta.memory} />}
          {meta.lane === "paid" && meta.costUsd !== undefined && <span>{formatUsd(meta.costUsd)}</span>}
          {meta.usage && !streaming && (
            <span title={meta.usageEstimated ? "Estimated; the provider did not report token counts" : undefined}>
              {meta.usageEstimated ? "~" : ""}
              {(meta.usage.inputTokens + meta.usage.outputTokens).toLocaleString()} tokens
            </span>
          )}
        </div>

        {meta.switches.length > 0 && (
          <ul className="mb-2 space-y-1">
            {meta.switches.map((s, i) => {
              const what = switchOutcome(meta, i);
              const name = <strong className="font-semibold text-text">{modelLabel(s.provider, s.model)}</strong>;
              return (
                <li key={i} className="animate-fade flex items-center gap-1.5 text-xs text-muted">
                  {what === "retried" ? (
                    <RotateCcw className="size-3.5 shrink-0 text-accent" aria-hidden="true" />
                  ) : what === "failed" ? (
                    <CircleAlert className="size-3.5 shrink-0 text-danger" aria-hidden="true" />
                  ) : (
                    <ArrowLeftRight className="size-3.5 shrink-0 text-accent" aria-hidden="true" />
                  )}
                  <span>
                    {what === "switched" && "Switched from "}
                    {name} · {s.reason}
                    {what === "retried" && " · tried again"}
                    {what === "failed" && " · failed"}
                  </span>
                </li>
              );
            })}
          </ul>
        )}

        {meta.droppedMessages ? (
          <p className="mb-2 flex items-center gap-1.5 text-xs text-muted">
            <Scissors className="size-3.5 shrink-0" aria-hidden="true" />
            {meta.droppedMessages} older message{meta.droppedMessages === 1 ? "" : "s"} left out to fit this model.
          </p>
        ) : null}

        {message.content && <Markdown text={message.content} streaming={streaming} />}
        {streaming && !message.content && <p className="caret text-muted" aria-label="Writing" />}

        {meta.status === "done" && meta.provider && meta.model && message.content && (
          <div className="-ml-1.5 mt-1 flex items-center gap-0.5">
            <CopyButton text={message.content} label="Copy answer" />
            <RateButtons rating={meta.rating} model={modelLabel(meta.provider, meta.model)} onRate={(v) => onRate(undefined, v)} />
          </div>
        )}
        {meta.status === "stopped" && (
          <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-muted">
            <Square className="size-3" aria-hidden="true" />
            Stopped.
          </p>
        )}
        {meta.status === "error" && (
          <div role="alert" className="mt-2 flex gap-3 rounded-theme-lg border border-danger/25 bg-danger/5 px-4 py-3 text-sm">
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-medium text-danger">{meta.error}</p>
              {meta.retryAt && meta.retryAt > now && (
                <p className="mt-1 flex items-center gap-1.5 text-muted">
                  <Clock className="size-3.5" aria-hidden="true" />
                  The next model should be free {formatWait(meta.retryAt - now)}.
                </p>
              )}
              {meta.switches.length > 0 && (
                <p className="mt-1 text-muted">Tried: {[...new Set(meta.switches.map((s) => providerName(s.provider)))].join(", ")}.</p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * What happened after a failed attempt: another model took over, the same one
 * was tried again (the router retries once after a server or network error),
 * or it was the last try of an answer that failed.
 */
function switchOutcome(meta: NonNullable<UiMessage["meta"]>, i: number): "switched" | "retried" | "failed" {
  const s = meta.switches[i];
  const next = i + 1 < meta.switches.length ? meta.switches[i + 1] : meta.status === "error" ? null : { provider: meta.provider, model: meta.model };
  if (!next) return "failed";
  return next.provider === s.provider && next.model === s.model ? "retried" : "switched";
}
