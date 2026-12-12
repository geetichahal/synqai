"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Logo } from "@/components/Logo";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import { chatStore, keysStore, useStore } from "@/lib/client/store";
import { useChat } from "@/lib/client/use-chat";
import { useNow } from "@/lib/client/use-now";
import { Composer } from "./Composer";
import { MessageView } from "./MessageView";
import { ModelPicker } from "./ModelPicker";
import { PaidConfirm } from "./PaidConfirm";
import { SettingsPanel } from "./SettingsPanel";

const SUGGESTIONS = [
  "Explain recursion like I'm 12, with a Python example",
  "Make a 5-day study plan for my DBMS exam",
  "What's the difference between TCP and UDP?",
  "Quiz me on photosynthesis: 5 questions",
];

export function ChatApp() {
  const messages = useStore(chatStore);
  const keys = useStore(keysStore);
  const { live, pendingPaid, send, stop, clear, busy } = useChat();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const now = useNow();
  const endRef = useRef<HTMLDivElement>(null);
  const hasKeys = Object.keys(keys).length > 0;
  const all = live ? [...messages, live] : messages;

  // Follow the reply as it streams, unless the student scrolled up to read.
  useEffect(() => {
    const nearBottom = window.innerHeight + window.scrollY >= document.body.scrollHeight - 160;
    if (nearBottom) endRef.current?.scrollIntoView({ block: "end" });
  }, [all.length, live?.content]);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-20 border-b-[length:var(--border-width)] border-line bg-bg/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center gap-1.5 px-3 py-3 sm:gap-3 sm:px-4">
          <Link href="/chat" aria-label="SynqAI home">
            <Logo />
          </Link>
          <div className="flex min-w-0 flex-1 justify-center">
            <ModelPicker disabled={busy} />
          </div>
          <ThemeSwitcher />
          {messages.length > 0 && (
            <button
              onClick={clear}
              disabled={busy}
              title="New chat"
              aria-label="New chat"
              className="rounded-full p-2 text-muted transition hover:bg-surface-2 hover:text-text disabled:opacity-40"
            >
              <svg viewBox="0 0 20 20" className="size-5" aria-hidden="true">
                <path d="M10 4v12M4 10h12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          )}
          <button
            onClick={() => setSettingsOpen(true)}
            aria-label="Settings"
            title="Settings"
            className="rounded-full p-2 text-muted transition hover:bg-surface-2 hover:text-text"
          >
            <svg viewBox="0 0 20 20" className="size-5" aria-hidden="true">
              <path
                d="M10 12.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM16.2 11.6l1.3 1-1.5 2.6-1.6-.5a6 6 0 01-1.6.9L12.5 18h-3l-.3-1.4a6 6 0 01-1.6-.9l-1.6.5-1.5-2.6 1.3-1a6 6 0 010-1.8l-1.3-1L6 7.2l1.6.5a6 6 0 011.6-.9L9.5 5h3l.3 1.4a6 6 0 011.6.9l1.6-.5 1.5 2.6-1.3 1a6 6 0 010 1.8z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-40 pt-6" role="log" aria-live="polite" aria-busy={busy}>
        {all.length === 0 ? (
          <EmptyState hasKeys={hasKeys} onAddKeys={() => setSettingsOpen(true)} onPick={send} />
        ) : (
          <div className="space-y-7">
            {all.map((m) => (
              <MessageView key={m.id} message={m} now={now} />
            ))}
          </div>
        )}
        <div ref={endRef} />
      </main>

      <div className="fixed inset-x-0 bottom-0 z-10 bg-gradient-to-t from-bg via-bg/95 to-transparent pb-4 pt-8">
        <div className="mx-auto max-w-3xl px-4">
          <Composer busy={busy} onSend={send} onStop={stop} />
          <p className="mt-2 text-center text-[11px] text-muted">
            Free models can make mistakes. Your keys and chats stay in this browser.
          </p>
        </div>
      </div>

      {settingsOpen && <SettingsPanel onClose={() => setSettingsOpen(false)} />}
      {pendingPaid && <PaidConfirm pending={pendingPaid} />}
    </div>
  );
}

function EmptyState({ hasKeys, onAddKeys, onPick }: { hasKeys: boolean; onAddKeys: () => void; onPick: (t: string) => void }) {
  return (
    <div className="animate-rise mx-auto max-w-xl pt-[12vh] text-center">
      <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">
        Every free AI.{" "}
        <span className="bg-gradient-to-r from-accent to-accent-2 bg-clip-text text-transparent">One chat.</span>
      </h1>
      <p className="mx-auto mt-4 max-w-md text-muted">
        When one model&apos;s free quota runs out, the next one takes over, and your conversation keeps going.
      </p>
      {hasKeys ? (
        <div className="mt-10 grid gap-3 sm:grid-cols-2">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              onClick={() => onPick(s)}
              className="rounded-theme border-theme bg-surface px-4 py-3 text-left text-sm shadow-theme transition hover:-translate-y-0.5 hover:shadow-glow"
            >
              {s}
            </button>
          ))}
        </div>
      ) : (
        <button
          onClick={onAddKeys}
          className="mt-10 rounded-full border-theme bg-accent px-6 py-3 font-semibold text-on-accent shadow-glow transition hover:scale-105"
        >
          Add your first free key →
        </button>
      )}
    </div>
  );
}
