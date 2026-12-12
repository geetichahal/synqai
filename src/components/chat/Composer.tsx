"use client";
import { useEffect, useRef, useState } from "react";
import { modelLabel } from "@/lib/client/labels";
import { useImprove } from "@/lib/client/use-improve";
import { clarityHint, clarityIssues, STYLES, type ImproveStyle } from "@/lib/prompt/optimize";

const HINT_DELAY_MS = 900;

export function Composer({
  busy,
  hasHistory,
  onSend,
  onStop,
}: {
  busy: boolean;
  hasHistory: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
}) {
  const [text, setText] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [hintFor, setHintFor] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const { state, improve, reset } = useImprove();
  const improving = state.status === "working";

  // Show the "unclear" hint only after the student pauses typing.
  useEffect(() => {
    const id = window.setTimeout(() => setHintFor(text), HINT_DELAY_MS);
    return () => window.clearTimeout(id);
  }, [text]);
  const hint = state.status === "idle" && hintFor === text ? clarityHint(clarityIssues(text, hasHistory)) : null;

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

  const grow = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  };

  const submit = () => {
    if (busy || improving || !text.trim()) return;
    onSend(text);
    setText("");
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
            <Sparkle className="size-3.5 text-accent" />
            <span className="font-semibold text-text">
              {improving ? "Improving…" : state.status === "error" ? "Couldn't improve it" : "Improved prompt"}
            </span>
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
                  className="rounded-full border-theme bg-accent px-3 py-1 text-xs font-semibold text-on-accent shadow-glow transition hover:brightness-110"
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

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="flex items-end gap-2 rounded-theme border-theme bg-surface p-2 shadow-theme transition focus-within:shadow-glow"
      >
        <label htmlFor="composer" className="sr-only">
          Message
        </label>
        <div className="min-w-0 flex-1">
          <textarea
            id="composer"
            ref={ref}
            rows={1}
            value={text}
            placeholder="Ask anything…"
            title="Enter to send, Shift+Enter for a new line"
            onChange={(e) => {
              setText(e.target.value);
              grow();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              }
            }}
            className="block max-h-[220px] min-h-[44px] w-full resize-none bg-transparent px-3 py-2.5 text-[15px] outline-none placeholder:text-muted"
          />
          {hint && (
            <p className="px-3 pb-1 text-[11px] text-muted">
              {hint} ·{" "}
              <button type="button" onClick={() => setMenuOpen(true)} className="font-medium text-accent underline-offset-2 hover:underline">
                Improve it
              </button>
            </p>
          )}
        </div>

        <div ref={menuRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            disabled={!text.trim() || busy || improving}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label="Improve prompt"
            title="Improve prompt"
            className="grid size-11 place-items-center rounded-[calc(var(--radius)-4px)] text-muted transition enabled:hover:bg-surface-2 enabled:hover:text-accent disabled:opacity-40"
          >
            <Sparkle className="size-5" />
          </button>
          {menuOpen && (
            <div role="menu" className="absolute bottom-full right-0 z-30 mb-2 w-60 rounded-theme border-theme bg-surface p-1.5 shadow-theme">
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

        {busy ? (
          <button
            type="button"
            onClick={onStop}
            aria-label="Stop"
            className="grid size-11 shrink-0 place-items-center rounded-[calc(var(--radius)-4px)] border-theme bg-surface-2 transition hover:scale-105"
          >
            <span className="size-3.5 rounded-sm bg-text" />
          </button>
        ) : (
          <button
            type="submit"
            aria-label="Send"
            disabled={!text.trim() || improving}
            className="grid size-11 shrink-0 place-items-center rounded-[calc(var(--radius)-4px)] border-theme bg-accent text-on-accent shadow-glow transition enabled:hover:scale-105 disabled:opacity-40 disabled:shadow-none"
          >
            <svg viewBox="0 0 20 20" className="size-5" aria-hidden="true">
              <path d="M10 16V4M4.5 9.5L10 4l5.5 5.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}
      </form>
    </div>
  );
}

function Sparkle({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 20 20" className={className} aria-hidden="true">
      <path
        d="M10 2.5l1.6 4.4 4.4 1.6-4.4 1.6L10 14.5l-1.6-4.4L4 8.5l4.4-1.6L10 2.5zM15.5 13l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7.7-1.8z"
        fill="currentColor"
      />
    </svg>
  );
}
