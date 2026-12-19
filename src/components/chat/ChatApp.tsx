"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CHAT_LIMIT_EVENT } from "@/lib/client/account";
import { chatStore, ensureLoaded, newChat, useOpenChat } from "@/lib/client/chats";
import { keysStore, STORAGE_FULL_EVENT, useStore } from "@/lib/client/store";
import { useChat } from "@/lib/client/use-chat";
import type { FileText } from "@/lib/files/files";
import { useOnline } from "@/lib/client/pwa";
import { useNow } from "@/lib/client/use-now";
import { BudgetAlert } from "./BudgetAlert";
import { ComparePicker, useCompare } from "./ComparePicker";
import { OrderPicker } from "./OrderPicker";
import { Composer } from "./Composer";
import { MessageView } from "./MessageView";
import { ModelPicker } from "./ModelPicker";
import { PaidConfirm } from "./PaidConfirm";

/**
 * Example questions on the empty chat, each one showing off something SynqAI
 * does. Clicking one sends the question as it is.
 */
const SUGGESTIONS = [
  { feature: "Knows who's answering", text: "Which AI model is answering me right now?" },
  { feature: "Math, properly typeset", text: "Solve x² − 5x + 6 = 0 step by step, with the formula you used" },
  { feature: "Code with highlighting", text: "Write binary search in Python and explain each line" },
  { feature: "Tables for revision", text: "Compare TCP and UDP in a table I can revise from" },
];

export function ChatApp() {
  const messages = useStore(chatStore);
  const { id: chatId, status } = useOpenChat();
  useEffect(() => {
    if (chatId && status === "loading") void ensureLoaded(chatId);
  }, [chatId, status]);
  const keys = useStore(keysStore);
  const { live, pendingPaid, send, stop, choose, rate, clear, busy } = useChat();
  const compareMode = useCompare();
  // In compare mode every question goes to the picked models at once.
  const ask = (text: string, files?: FileText[]) => send(text, compareMode.on && compareMode.picks.length >= 2 ? compareMode.picks : undefined, files);
  const now = useNow();
  const online = useOnline();
  const [storageFull, setStorageFull] = useState(false);
  const [chatLimit, setChatLimit] = useState(false);
  // A notice about one chat doesn't carry over to another.
  const [noticeFor, setNoticeFor] = useState(chatId);
  if (noticeFor !== chatId) {
    setNoticeFor(chatId);
    setStorageFull(false);
  }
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
    const onLimit = () => setChatLimit(true);
    window.addEventListener(STORAGE_FULL_EVENT, onFull);
    window.addEventListener(CHAT_LIMIT_EVENT, onLimit);
    return () => {
      window.removeEventListener(STORAGE_FULL_EVENT, onFull);
      window.removeEventListener(CHAT_LIMIT_EVENT, onLimit);
    };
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
  // Opening another chat starts at its newest message.
  useEffect(() => {
    followRef.current = true;
    window.scrollTo({ top: document.documentElement.scrollHeight });
  }, [chatId, status]);
  const canWrite = status === "new" || status === "ready";

  return (
    <div className="flex min-h-[calc(100dvh-3.5rem)] flex-col md:min-h-dvh">
      <header className="sticky top-14 z-20 border-b-[length:var(--border-width)] border-line bg-bg/90 backdrop-blur md:top-0">
        <div className="mx-auto flex h-14 max-w-3xl items-center gap-2 px-4">
          <div className="flex min-w-0 flex-1">
            <ModelPicker disabled={busy} />
          </div>
          {messages.length > 0 && (
            <button
              onClick={clear}
              disabled={busy}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border-theme bg-surface px-3 text-sm font-medium transition hover:bg-surface-2 disabled:opacity-40 md:hidden"
            >
              <svg viewBox="0 0 20 20" className="size-4" aria-hidden="true">
                <path d="M10 4v12M4 10h12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
              New chat
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-56 pt-6" style={dockHeight ? { paddingBottom: dockHeight + 24 } : undefined} role="log" aria-live="polite" aria-busy={busy}>
        {status === "loading" ? (
          <p className="flex items-center justify-center gap-3 pt-[20vh] text-sm text-muted" role="status">
            <span className="size-4 animate-spin rounded-full border-2 border-accent border-t-transparent" aria-hidden="true" />
            Opening chat…
          </p>
        ) : status === "error" ? (
          <div className="pt-[20vh] text-center" role="alert">
            <p className="font-medium">Couldn&apos;t open this chat</p>
            <p className="mt-1 text-sm text-muted">Check your internet connection, then try again.</p>
            <button type="button" onClick={() => chatId && void ensureLoaded(chatId)} className="mt-4 text-sm font-medium text-accent underline underline-offset-4">
              Try again
            </button>
          </div>
        ) : status === "missing" ? (
          <div className="pt-[20vh] text-center" role="alert">
            <p className="font-medium">This chat was deleted</p>
            <p className="mt-1 text-sm text-muted">It may have been deleted on another device.</p>
            <button type="button" onClick={newChat} className="mt-4 text-sm font-medium text-accent underline underline-offset-4">
              Start a new chat
            </button>
          </div>
        ) : all.length === 0 ? (
          <EmptyState hasKeys={hasKeys} onPick={ask} />
        ) : (
          <div className="space-y-7">
            {all.map((m) => (
              <MessageView key={m.id} message={m} now={now} onChoose={(i) => choose(m.id, i)} onRate={(i, v) => rate(m.id, i, v)} />
            ))}
          </div>
        )}
      </main>

      <div ref={dockRef} className="fixed inset-x-0 bottom-0 z-10 bg-gradient-to-t from-bg via-bg to-bg/0 pb-4 pt-6 md:left-60">
        <div className="mx-auto max-w-3xl px-4">
          <BudgetAlert />
          {!online && (
            <p role="status" className="mb-2 rounded-full border-theme bg-surface px-4 py-2 text-center text-xs text-warn shadow-theme">
              You&apos;re offline. Chats you&apos;ve opened are here; new answers need the internet.
            </p>
          )}
          {storageFull && (
            <p role="alert" className="mb-2 rounded-theme border-theme bg-surface px-4 py-2 text-xs text-warn shadow-theme">
              This chat is too big to save (large files). Start a new chat to keep saving.
            </p>
          )}
          {chatLimit && (
            <p role="alert" className="mb-2 rounded-theme border-theme bg-surface px-4 py-2 text-xs text-warn shadow-theme">
              You have 500 saved chats, the most an account can keep. Delete some old ones from the list to save new chats.
            </p>
          )}
          {canWrite && hasKeys &&
            (compareMode.on ? (
              <ComparePicker disabled={busy} />
            ) : (
              <div className="relative flex items-start gap-1.5">
                <ComparePicker disabled={busy} />
                <OrderPicker disabled={busy} />
              </div>
            ))}
          {canWrite && <Composer busy={busy} hasHistory={messages.length > 0} onSend={ask} onStop={stop} />}
          <p className="mt-2 text-center text-[11px] text-muted">
            Free models can make mistakes. Your chats and keys are saved to your account.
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
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
        Every free AI.{" "}
        <span className="whitespace-nowrap text-accent">One chat.</span>
      </h1>
      <p className="mx-auto mt-3 max-w-md text-[15px] leading-relaxed text-muted">
        When one model&apos;s free quota runs out, the next one takes over, and your conversation keeps going.
      </p>
      {hasKeys ? (
        <div className="mt-10 grid gap-3 sm:grid-cols-2">
          {SUGGESTIONS.map((s) => (
            <button
              key={s.text}
              onClick={() => onPick(s.text)}
              className="rounded-theme border-theme bg-surface px-4 py-3 text-left transition hover:border-accent/40 hover:bg-surface-2"
            >
              <span className="block text-xs font-medium text-accent">{s.feature}</span>
              <span className="mt-1 block text-sm leading-snug">{s.text}</span>
            </button>
          ))}
          <p className="text-xs leading-relaxed text-muted sm:col-span-2">
            SynqAI picks a model for you. Choose which one it tries first with{" "}
            <span className="font-medium text-text">First</span> above the message box, or fix one model from{" "}
            <span className="font-medium text-text">Auto</span> at the top. Also try: attach a PDF or Word file with the
            paperclip, speak your question with the mic, or turn on <span className="font-medium text-text">Compare</span>{" "}
            above the message box to ask two models at once.
          </p>
        </div>
      ) : (
        <Link
          href="/setup"
          className="mt-8 inline-flex h-10 items-center rounded-lg bg-accent px-5 text-sm font-medium text-on-accent transition hover:opacity-90"
        >
          Add your first free key →
        </Link>
      )}
    </div>
  );
}
