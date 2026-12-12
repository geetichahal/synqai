"use client";
import { useRef, useState } from "react";

export function Composer({ busy, onSend, onStop }: { busy: boolean; onSend: (text: string) => void; onStop: () => void }) {
  const [text, setText] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);

  const grow = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  };

  const submit = () => {
    if (busy || !text.trim()) return;
    onSend(text);
    setText("");
    requestAnimationFrame(grow);
  };

  return (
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
        className="max-h-[220px] min-h-[44px] flex-1 resize-none bg-transparent px-3 py-2.5 text-[15px] outline-none placeholder:text-muted"
      />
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
          disabled={!text.trim()}
          className="grid size-11 shrink-0 place-items-center rounded-[calc(var(--radius)-4px)] border-theme bg-accent text-on-accent shadow-glow transition enabled:hover:scale-105 disabled:opacity-40 disabled:shadow-none"
        >
          <svg viewBox="0 0 20 20" className="size-5" aria-hidden="true">
            <path d="M10 16V4M4.5 9.5L10 4l5.5 5.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      )}
    </form>
  );
}
