"use client";
import { X } from "lucide-react";
/** A small card for an attached file: in the message box while attaching, and above the question once sent. */
import { describeFile, KIND_LABEL, type FileKind, type FileText } from "@/lib/files/files";

const TONE: Record<FileKind, string> = {
  pdf: "var(--danger)",
  docx: "var(--accent)",
  csv: "var(--ok)",
  txt: "var(--muted)",
};

export function FileIcon({ kind, failed }: { kind?: FileKind; failed?: boolean }) {
  return (
    <span
      className={`grid size-8 shrink-0 place-items-center rounded-[calc(var(--radius)-6px)] font-bold tracking-wide text-on-accent ${
        failed ? "text-base" : "text-[9px]"
      } ${!kind && !failed ? "animate-pulse" : ""}`}
      style={{ background: failed ? "var(--danger)" : kind ? TONE[kind] : "var(--muted)" }}
      aria-hidden="true"
    >
      {failed ? "!" : kind ? (kind === "docx" ? "DOC" : KIND_LABEL[kind].toUpperCase().slice(0, 4)) : ""}
    </span>
  );
}

export function FileChip({
  name,
  file,
  status = "ready",
  error,
  onRemove,
}: {
  name: string;
  file?: FileText;
  status?: "reading" | "ready" | "error";
  error?: string;
  onRemove?: () => void;
}) {
  return (
    <div
      className={`flex max-w-full items-center gap-2 rounded-theme border-theme bg-surface py-1.5 pl-1.5 shadow-theme-sm ${onRemove ? "pr-1" : "pr-3"} ${
        status === "error" ? "text-danger" : ""
      }`}
    >
      <FileIcon kind={file?.kind} failed={status === "error"} />
      <div className="min-w-0">
        <p className="max-w-[14rem] truncate text-xs font-semibold text-text" title={name}>
          {name}
        </p>
        <p className={`max-w-[14rem] text-[11px] ${status === "error" ? "leading-snug text-danger" : "truncate text-muted"}`}>
          {status === "reading" ? "Reading…" : status === "error" ? error : file ? describeFile(file) + (file.truncated ? " · cut to fit" : "") : ""}
        </p>
      </div>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${name}`}
          className="ml-1 grid size-6 shrink-0 place-items-center rounded-full text-muted transition hover:bg-surface-2 hover:text-text"
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
