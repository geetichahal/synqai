"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Logo } from "@/components/Logo";
import { NavLinks } from "@/components/NavLinks";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import { chatStore, keysStore, STORAGE_FULL_EVENT, useStore } from "@/lib/client/store";
import { useChat } from "@/lib/client/use-chat";
import type { FileText } from "@/lib/files/files";
import { useOnline } from "@/lib/client/pwa";
import { useNow } from "@/lib/client/use-now";
import { BudgetAlert } from "./BudgetAlert";
import { ComparePicker, useCompare } from "./ComparePicker";
import { Composer } from "./Composer";
import { MessageView } from "./MessageView";
import { ModelPicker } from "./ModelPicker";
import { PaidConfirm } from "./PaidConfirm";

const SUGGESTIONS = [
  "Explain recursion like I'm 12, with a Python example",
  "Make a 5-day study plan for my DBMS exam",
  "What's the difference between TCP and UDP?",
  "Quiz me on photosynthesis: 5 questions",
];

export function ChatApp() {
  const messages = useStore(chatStore);
  const keys = useStore(keysStore);
  const { live, pendingPaid, send, stop, choose, rate, clear, busy } = useChat();
  const compareMode = useCompare();
  // In compare mode every question goes to the picked models at once.
  const ask = (text: string, files?: FileText[]) => send(text, compareMode.on && compareMode.picks.length >= 2 ? compareMode.picks : undefined, files);
  const now = useNow();
  const online = useOnline();
  const [storageFull, setStorageFull] = useState(false);
  // The message area at the bottom grows (files, suggestions, alerts): keep the last answer clear of it.
  const dockRef = useRef<HTMLDivElement>(null);
  const [dockHeight, setDockHeight] = useState(0);
  useEffect(() => {
    const el = dockRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setDockHeight(el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const onFull = () => setStorageFull(true);
    window.addEventListener(STORAGE_FULL_EVENT, onFull);
    return () => window.removeEventListener(STORAGE_FULL_EVENT, onFull);
  }, []);
  const hasKeys = Object.keys(keys).length > 0;
  const all = live ? [...messages, live] : messages;

  // Follow the reply as it streams, unless the student scrolled up to read.
  // Whether they're at the bottom is decided when they scroll, before the page grows.
  const followRef = useRef(true);
  useEffect(() => {
    const onScroll = () => {
      followRef.current = window.innerHeight + window.scrollY >= document.body.scrollHeight - 160;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    // To the very bottom: the end of the chat then sits just above the message box, not behind it.
    if (followRef.current) window.scrollTo({ top: document.documentElement.scrollHeight });
  }, [all.length, live?.content, dockHeight]);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-20 border-b-[length:var(--border-width)] border-line bg-bg/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center gap-1.5 px-3 py-3 sm:gap-3 sm:px-4">
          <Link href="/" aria-label="SynqAI home">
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
          <NavLinks />
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-56 pt-6" style={dockHeight ? { paddingBottom: dockHeight + 24 } : undefined} role="log" aria-live="polite" aria-busy={busy}>
        {all.length === 0 ? (
          <EmptyState hasKeys={hasKeys} onPick={ask} />
        ) : (
          <div className="space-y-7">
            {all.map((m) => (
              <MessageView key={m.id} message={m} now={now} onChoose={(i) => choose(m.id, i)} onRate={(i, v) => rate(m.id, i, v)} />
            ))}
          </div>
        )}
      </main>

      <div ref={dockRef} className="fixed inset-x-0 bottom-0 z-10 bg-gradient-to-t from-bg via-bg/95 to-transparent pb-4 pt-8">
        <div className="mx-auto max-w-3xl px-4">
          <BudgetAlert />
          {!online && (
            <p role="status" className="mb-2 rounded-full border-theme bg-surface px-4 py-2 text-center text-xs text-warn shadow-theme">
              You&apos;re offline. Your chats are all here; new answers need the internet.
            </p>
          )}
          {storageFull && (
            <p role="alert" className="mb-2 rounded-theme border-theme bg-surface px-4 py-2 text-xs text-warn shadow-theme">
              This browser&apos;s storage is full, so the latest messages won&apos;t be kept after a reload. Start a new chat (+) to free space.
            </p>
          )}
          {hasKeys && <ComparePicker disabled={busy} />}
          <Composer busy={busy} hasHistory={messages.length > 0} onSend={ask} onStop={stop} />
          <p className="mt-2 text-center text-[11px] text-muted">
            Free models can make mistakes. Your keys and chats stay in this browser.
          </p>
        </div>
      </div>

      {pendingPaid && <PaidConfirm pending={pendingPaid} />}
    </div>
  );
}

function EmptyState({ hasKeys, onPick }: { hasKeys: boolean; onPick: (t: string) => void }) {
  return (
    <div className="animate-rise mx-auto max-w-xl pt-[12vh] text-center">
      <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">
        Every free AI.{" "}
        <span className="whitespace-nowrap bg-gradient-to-r from-accent to-accent-2 bg-clip-text text-transparent">One chat.</span>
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
        <Link
          href="/setup"
          className="mt-10 inline-block rounded-full border-theme bg-accent px-6 py-3 font-semibold text-on-accent shadow-glow transition hover:scale-105"
        >
          Add your first free key →
        </Link>
      )}
    </div>
  );
}
