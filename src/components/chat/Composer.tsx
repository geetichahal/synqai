"use client";
import { ArrowUp, Mic, Paperclip, Sparkles, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { modelLabel } from "@/lib/client/labels";
import { useImprove } from "@/lib/client/use-improve";
import { useVoice } from "@/lib/client/use-voice";
import { FileReadError, readFileText } from "@/lib/files/extract";
import { ACCEPT, MAX_FILES, rejectReason, starterPrompts, type FileText } from "@/lib/files/files";
import { clarityHint, clarityIssues, STYLES, type ImproveStyle } from "@/lib/prompt/optimize";
import { FileChip } from "./FileChip";

const HINT_DELAY_MS = 900;
/** The toolbar's icon buttons: attach, voice, improve. */
const TOOL = "grid size-9 shrink-0 place-items-center rounded-lg text-muted transition enabled:hover:bg-surface-2 enabled:hover:text-text disabled:opacity-40";

type Attachment =
  | { id: string; name: string; status: "reading" }
  | { id: string; name: string; status: "ready"; file: FileText }
  | { id: string; name: string; status: "error"; error: string };

export function Composer({
  busy,
  hasHistory,
  onSend,
  onStop,
}: {
  busy: boolean;
  hasHistory: boolean;
  onSend: (text: string, files?: FileText[]) => void;
  onStop: () => void;
}) {
  const [text, setText] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [hintFor, setHintFor] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const { state, improve, reset } = useImprove();
  const improving = state.status === "working";

  // Show the "unclear" hint only after the user pauses typing.
  useEffect(() => {
    const id = window.setTimeout(() => setHintFor(text), HINT_DELAY_MS);
    return () => window.clearTimeout(id);
  }, [text]);
  const grow = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  };

  // Voice typing: words heard are added after what was in the box when the mic started.
  const voiceBase = useRef("");
  const voice = useVoice((heard) => {
    const base = voiceBase.current.trimEnd();
    setText(base && heard ? `${base} ${heard}` : base || heard);
    requestAnimationFrame(grow);
  });

  const ready = attachments.flatMap((a) => (a.status === "ready" ? [a.file] : []));
  const reading = attachments.some((a) => a.status === "reading");
  // A short question about an attached file ("summarise this") is clear enough.
  const hint = state.status === "idle" && hintFor === text && !voice.listening ? clarityHint(clarityIssues(text, hasHistory || ready.length > 0)) : null;
  const canSend = !improving && !reading && (text.trim().length > 0 || ready.length > 0);

  const addFiles = (list: FileList | File[]) => {
    let count = attachments.filter((a) => a.status !== "error").length;
    const next: Attachment[] = [];
    for (const file of Array.from(list)) {
      const id = crypto.randomUUID();
      const reason = rejectReason(file, count);
      if (reason) {
        next.push({ id, name: file.name, status: "error", error: reason });
        continue;
      }
      count++;
      next.push({ id, name: file.name, status: "reading" });
      readFileText(file).then(
        (read) => setAttachments((all) => all.map((a) => (a.id === id ? { id, name: file.name, status: "ready", file: read } : a))),
        (e) => {
          const error = e instanceof FileReadError ? e.message : "This file couldn't be read.";
          if (!(e instanceof FileReadError)) console.error(e);
          setAttachments((all) => all.map((a) => (a.id === id ? { id, name: file.name, status: "error", error } : a)));
        },
      );
    }
    setAttachments((all) => [...all, ...next]);
  };
  const removeFile = (id: string) => setAttachments((all) => all.filter((a) => a.id !== id));

  const toggleMic = () => {
    if (voice.listening) return voice.stop();
    voiceBase.current = text;
    voice.start();
    ref.current?.focus();
  };

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [menuOpen]);

  const submit = (question = text) => {
    if (busy || !canSend) return;
    if (voice.listening) voice.stop();
    onSend(question, ready.length ? ready : undefined);
    setText("");
    setAttachments([]);
    reset();
    requestAnimationFrame(grow);
  };

  const run = (style: ImproveStyle) => {
    setMenuOpen(false);
    void improve(text, style);
  };

  const useSuggestion = () => {
    if (state.status !== "done") return;
    setText(state.text);
    reset();
    requestAnimationFrame(() => {
      grow();
      ref.current?.focus();
    });
  };

  return (
    <div>
      {state.status !== "idle" && (
        <div className="animate-rise mb-2 rounded-theme border-theme bg-surface p-3 shadow-theme" role="status" aria-live="polite">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            <Sparkles className="size-3.5 text-accent" aria-hidden="true" />
            <span className="font-semibold text-text">{improving ? "Improving…" : state.status === "error" ? "Couldn't improve it" : "Improved prompt"}</span>
            <span>· {STYLES.find((s) => s.id === state.style)?.label}</span>
            {state.status === "done" && <span>· by {modelLabel(state.provider, state.model)}</span>}
            <button type="button" onClick={reset} className="ml-auto rounded-full px-2 py-0.5 hover:bg-surface-2 hover:text-text">
              {improving ? "Cancel" : "Keep mine"}
            </button>
          </div>

          {state.status === "error" ? (
            <p className="mt-2 text-sm text-danger">{state.message}</p>
          ) : (
            <p className={`mt-2 max-h-48 overflow-y-auto whitespace-pre-wrap text-sm ${improving ? "caret" : ""}`}>{state.text}</p>
          )}

          {!improving && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {state.status === "done" && (
                <button
                  type="button"
                  onClick={useSuggestion}
                  className="rounded-lg bg-accent px-3 py-1 text-xs font-semibold text-on-accent transition hover:brightness-110"
                >
                  Use this
                </button>
              )}
              {STYLES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => run(s.id)}
                  title={s.hint}
                  className="rounded-full border-theme bg-surface-2 px-2.5 py-1 text-xs text-muted transition hover:text-text"
                >
                  {s.id === state.style ? "Try again" : s.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {ready.length > 0 && !text.trim() && !busy && !reading && (
        <div className="animate-rise mb-2 flex flex-wrap gap-1.5" aria-label="Suggested questions about your file">
          {starterPrompts(ready).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => submit(p)}
              className="rounded-full border-theme bg-surface px-3 py-1 text-xs font-medium shadow-theme transition hover:border-accent/40"
            >
              {p}
            </button>
          ))}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
        }}
        onDrop={(e) => {
          if (!e.dataTransfer.files.length) return;
          e.preventDefault();
          setDragging(false);
          addFiles(e.dataTransfer.files);
        }}
        className={`relative rounded-theme-lg border-theme bg-surface p-2 shadow-theme transition focus-within:border-accent/50 focus-within:shadow-glow ${dragging ? "border-accent shadow-glow" : ""}`}
      >
        {dragging && (
          <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-theme bg-surface/90 text-sm font-semibold text-accent">
            Drop PDF, Word, text or CSV files
          </div>
        )}
        {attachments.length > 0 && (
          <ul className="flex flex-wrap gap-1.5 px-1 pb-2" aria-label="Attached files">
            {attachments.map((a) => (
              <li key={a.id} className="max-w-full">
                <FileChip
                  name={a.name}
                  status={a.status}
                  file={a.status === "ready" ? a.file : undefined}
                  error={a.status === "error" ? a.error : undefined}
                  onRemove={() => removeFile(a.id)}
                />
              </li>
            ))}
          </ul>
        )}
        <input
          ref={fileInput}
          type="file"
          accept={ACCEPT}
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <label htmlFor="composer" className="sr-only">
          Message
        </label>
        <div className="min-w-0">
          <textarea
            id="composer"
            ref={ref}
            rows={1}
            value={text}
            placeholder={voice.listening ? "Listening…" : ready.length ? "Ask about it…" : "Ask anything…"}
            title="Enter to send, Shift+Enter for a new line"
            onChange={(e) => {
              setText(e.target.value);
              grow();
            }}
            onPaste={(e) => {
              if (e.clipboardData.files.length) {
                e.preventDefault();
                addFiles(e.clipboardData.files);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              }
            }}
            className="block max-h-[220px] min-h-[48px] w-full resize-none bg-transparent px-2.5 py-2 text-[15px] leading-relaxed outline-none placeholder:text-muted"
          />
          {voice.error && (
            <p role="alert" className="px-3 pb-1 text-[11px] text-danger">
              {voice.error}
            </p>
          )}
          {hint && (
            <p className="px-3 pb-1 text-[11px] text-muted">
              {hint} ·{" "}
              <button type="button" onClick={() => setMenuOpen(true)} className="font-medium text-accent underline-offset-2 hover:underline">
                Improve it
              </button>
            </p>
          )}
        </div>

        <div className="mt-1 flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            disabled={busy || attachments.filter((a) => a.status !== "error").length >= MAX_FILES}
            aria-label="Attach files"
            title="Attach PDF, Word, text or CSV (up to 3)"
            className={TOOL}
          >
            <Paperclip className="size-[18px]" aria-hidden="true" />
          </button>
          {voice.supported && (
            <button
              type="button"
              onClick={toggleMic}
              disabled={busy || improving}
              aria-pressed={voice.listening}
              aria-label={voice.listening ? "Stop voice typing" : "Voice typing"}
              title={voice.listening ? "Stop" : "Voice typing (your browser's speech service turns speech into text)"}
              className={voice.listening ? `${TOOL} animate-pulse !bg-danger !text-white` : TOOL}
            >
              <Mic className="size-[18px]" aria-hidden="true" />
            </button>
          )}

          <div ref={menuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              disabled={!text.trim() || busy || improving}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label="Improve prompt"
              title="Improve prompt"
              className={`${TOOL} enabled:hover:!text-accent`}
            >
              <Sparkles className="size-[18px]" aria-hidden="true" />
            </button>
            {menuOpen && (
              <div
                role="menu"
                className="animate-rise absolute bottom-full left-0 z-30 mb-2 w-64 rounded-theme-lg border-theme bg-surface p-1.5 shadow-theme-lg"
              >
                <p className="px-2.5 pb-1 pt-1.5 text-[11px] font-semibold text-muted">Improve my prompt</p>
                {STYLES.map((s) => (
                  <button
                    key={s.id}
                    role="menuitem"
                    type="button"
                    onClick={() => run(s.id)}
                    className="block w-full rounded-[calc(var(--radius)-6px)] px-2.5 py-2 text-left transition hover:bg-surface-2"
                  >
                    <span className="block text-sm font-medium">{s.label}</span>
                    <span className="block text-[11px] text-muted">{s.hint}</span>
                  </button>
                ))}
                <p className="px-2.5 pb-1 pt-1.5 text-[10px] text-muted">Uses one free request. Nothing is sent until you choose.</p>
              </div>
            )}
          </div>

          <span className="flex-1" />
          <span className="mr-1.5 hidden text-[11px] text-muted lg:inline">Enter to send · Shift+Enter for a new line</span>
          {busy ? (
            <button
              type="button"
              onClick={onStop}
              aria-label="Stop"
              className="grid size-9 shrink-0 place-items-center rounded-lg border-theme bg-surface-2 text-text transition hover:border-line-strong"
            >
              <Square className="size-3.5" fill="currentColor" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="submit"
              aria-label="Send"
              disabled={!canSend}
              className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-on-accent shadow-theme-sm transition enabled:hover:bg-accent-hover disabled:bg-surface-3 disabled:text-muted disabled:shadow-none"
            >
              <ArrowUp className="size-[18px]" strokeWidth={2.4} aria-hidden="true" />
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
