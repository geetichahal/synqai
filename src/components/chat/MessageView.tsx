"use client";
import { SyncMark } from "@/components/Logo";
import { formatUsd, formatWait, modelLabel, providerName } from "@/lib/client/labels";
import type { UiMessage } from "@/lib/client/store";
import { CompareView } from "./CompareView";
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
          className="max-w-[85%] whitespace-pre-wrap rounded-theme rounded-br-md border-theme px-4 py-2.5 text-on-accent shadow-theme"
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

  return (
    <div className="animate-rise flex gap-3">
      <div className="mt-1 hidden sm:block">
        <SyncMark className="size-7" spinning={streaming && !message.content} />
      </div>
      <div className="min-w-0 flex-1">
        {/* Which model answered, and the models it switched away from */}
        <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          {meta.provider && meta.model ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border-theme bg-surface px-2 py-0.5 font-medium text-text">
              <span className={`size-1.5 rounded-full ${meta.lane === "paid" ? "bg-warn" : "bg-ok"}`} />
              {modelLabel(meta.provider, meta.model)}
            </span>
          ) : streaming ? (
            <span>{meta.remembering ? "Updating memory…" : "Choosing a model…"}</span>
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
            {meta.switches.map((s, i) => (
              <li key={i} className="flex items-center gap-1.5 text-xs text-muted">
                <svg viewBox="0 0 20 20" className="size-3.5 shrink-0 text-accent-2" aria-hidden="true">
                  <path d="M4 6h9l-3-3M16 14H7l3 3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span>
                  Switched from <strong className="font-semibold text-text">{modelLabel(s.provider, s.model)}</strong> · {s.reason}
                </span>
              </li>
            ))}
          </ul>
        )}

        {meta.droppedMessages ? (
          <p className="mb-2 text-xs text-muted">
            {meta.droppedMessages} older message{meta.droppedMessages === 1 ? "" : "s"} left out to fit this model.
          </p>
        ) : null}

        {message.content && <Markdown text={message.content} streaming={streaming} />}
        {streaming && !message.content && <p className="caret text-muted" aria-label="Writing" />}

        {meta.status === "done" && meta.provider && meta.model && message.content && (
          <div className="-ml-1.5 mt-1">
            <RateButtons rating={meta.rating} model={modelLabel(meta.provider, meta.model)} onRate={(v) => onRate(undefined, v)} />
          </div>
        )}
        {meta.status === "stopped" && <p className="mt-2 text-xs text-muted">Stopped.</p>}
        {meta.status === "error" && (
          <div role="alert" className="mt-2 rounded-theme border-theme bg-surface px-4 py-3 text-sm">
            <p className="font-medium text-danger">{meta.error}</p>
            {meta.retryAt && meta.retryAt > now && (
              <p className="mt-1 text-muted">The next model should be free {formatWait(meta.retryAt - now)}.</p>
            )}
            {meta.switches.length > 0 && (
              <p className="mt-1 text-muted">Tried: {[...new Set(meta.switches.map((s) => providerName(s.provider)))].join(", ")}.</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
