"use client";
import { ArrowRight, Code, Columns2, KeyRound, ListOrdered, Mic, Paperclip, Plus, RefreshCw, Repeat2, Sigma, Table2, Trash2, WifiOff, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { SyncNodes } from "@/components/SyncNodes";
import { buttonPrimary, buttonSecondary } from "@/components/ui";
import { CHAT_LIMIT_EVENT, useAccount } from "@/lib/client/account";
import { chatStore, ensureLoaded, newChat, useOpenChat } from "@/lib/client/chats";
import { keysStore, STORAGE_FULL_EVENT, useStore } from "@/lib/client/store";
import { useChat } from "@/lib/client/use-chat";
import type { FileText } from "@/lib/files/files";
import { useOnline } from "@/lib/client/pwa";
import { useNow } from "@/lib/client/use-now";
import { BudgetAlert } from "./BudgetAlert";
import { ChatStatus, QuotaChip } from "./ChatStatus";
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
const SUGGESTIONS: { feature: string; text: string; icon: LucideIcon }[] = [
  { feature: "Knows who's answering", text: "Which AI model is answering me right now?", icon: Repeat2 },
  { feature: "Maths, properly typeset", text: "Solve x² − 5x + 6 = 0 step by step, with the formula you used", icon: Sigma },
  { feature: "Code you can copy", text: "Write binary search in Python and explain each line", icon: Code },
  { feature: "Tables at a glance", text: "Compare renting and buying a home in a simple table", icon: Table2 },
];

/** Short tips under the suggestions: what else the chat can do. */
const TIPS: { icon: LucideIcon; label: string; detail: string }[] = [
  { icon: ListOrdered, label: "First", detail: "choose who answers first" },
  { icon: Columns2, label: "Compare", detail: "ask 2–3 models at once" },
  { icon: Paperclip, label: "Attach", detail: "PDF, Word, text or CSV" },
  { icon: Mic, label: "Speak", detail: "type with your voice" },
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

  // Follow the reply as it streams, unless the user scrolled up to read.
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
      <header className="sticky top-14 z-20 border-b-[length:var(--border-width)] border-line bg-bg md:top-0">
        <div className="mx-auto flex h-14 max-w-3xl items-center gap-2 px-4">
          <ModelPicker disabled={busy} />
          <div className="flex min-w-0 flex-1 pl-1">
            <ChatStatus live={live} last={messages.at(-1)} />
          </div>
          {hasKeys && <QuotaChip />}
          {messages.length > 0 && (
            <button
              onClick={clear}
              disabled={busy}
              aria-label="New chat"
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg border-theme bg-surface text-accent shadow-theme-sm transition hover:bg-surface-2 disabled:opacity-40 md:hidden"
            >
              <Plus className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-56 pt-6" style={dockHeight ? { paddingBottom: dockHeight + 24 } : undefined} role="log" aria-live="polite" aria-busy={busy}>
        {status === "loading" ? (
          <p className="flex flex-col items-center justify-center gap-3 pt-[20vh] text-sm text-muted" role="status">
            <SyncNodes state="processing" className="size-10" />
            Opening chat…
          </p>
        ) : status === "error" ? (
          <StateNote icon={<SyncNodes state="error" className="size-10" />} title="Couldn't open this chat" text="Check your internet connection, then try again.">
            <button type="button" onClick={() => chatId && void ensureLoaded(chatId)} className={buttonSecondary}>
              <RefreshCw className="size-4" aria-hidden="true" />
              Try again
            </button>
          </StateNote>
        ) : status === "missing" ? (
          <StateNote icon={<Trash2 className="size-6 text-muted" />} title="This chat was deleted" text="It may have been deleted on another device.">
            <button type="button" onClick={newChat} className={buttonPrimary}>
              <Plus className="size-4" aria-hidden="true" />
              Start a new chat
            </button>
          </StateNote>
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

      <div ref={dockRef} className="fixed inset-x-0 bottom-0 z-10 bg-gradient-to-t from-bg via-bg to-bg/0 pb-[max(1rem,env(safe-area-inset-bottom))] pt-6 transition-[left] duration-200 ease-theme md:left-[var(--sidebar-w)]">
        <div className="mx-auto max-w-3xl px-4">
          <BudgetAlert />
          {!online && (
            <p role="status" className="mb-2 flex items-center justify-center gap-2 rounded-full border-theme bg-surface px-4 py-2 text-center text-xs text-warn shadow-theme-sm">
              <WifiOff className="size-3.5 shrink-0" aria-hidden="true" />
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
          <p className="mt-2 text-center text-[11px] text-muted">Free models can make mistakes. Your chats and keys are saved to your account.</p>
        </div>
      </div>

      {pendingPaid && <PaidConfirm pending={pendingPaid} />}
    </div>
  );
}

function StateNote({ icon, title, text, children }: { icon: React.ReactNode; title: string; text: string; children: React.ReactNode }) {
  return (
    <div className="animate-rise flex flex-col items-center pt-[18vh] text-center" role="alert">
      <span className="grid size-16 place-items-center rounded-full bg-surface-2">{icon}</span>
      <p className="mt-4 font-display text-lg font-semibold">{title}</p>
      <p className="mt-1 text-sm text-muted">{text}</p>
      <div className="mt-5">{children}</div>
    </div>
  );
}

function EmptyState({ hasKeys, onPick }: { hasKeys: boolean; onPick: (t: string) => void }) {
  const { user } = useAccount();
  const first = user?.name.trim().split(/\s+/)[0];
  return (
    <div className="animate-rise mx-auto max-w-2xl pt-[9vh] text-center">
      <span className="mx-auto grid size-16 place-items-center rounded-2xl border-theme bg-surface shadow-theme-sm">
        <SyncNodes state="idle" className="size-10" />
      </span>
      {first && <p className="mt-6 text-sm font-medium text-accent">Hi {first}</p>}
      <h1 className={`${first ? "mt-1.5" : "mt-6"} text-3xl font-semibold tracking-tight sm:text-[40px] sm:leading-[1.1]`}>
        Every free AI. <span className="whitespace-nowrap text-accent">One chat.</span>
      </h1>
      <p className="mx-auto mt-3 max-w-md text-[15px] leading-relaxed text-muted">
        When one model&apos;s free quota runs out, the next one takes over, and your conversation keeps going.
      </p>
      {hasKeys ? (
        <>
          <div className="mt-9 grid gap-2.5 text-left sm:grid-cols-2">
            {SUGGESTIONS.map((s) => {
              const Icon = s.icon;
              return (
                <button
                  key={s.text}
                  onClick={() => onPick(s.text)}
                  className="group flex gap-3 rounded-theme-lg border-theme bg-surface p-3.5 text-left shadow-theme-sm transition hover:-translate-y-px hover:border-accent/40 hover:shadow-theme"
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent" aria-hidden="true">
                    <Icon className="size-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-medium text-accent">{s.feature}</span>
                    <span className="mt-0.5 block text-sm leading-snug">{s.text}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <ul className="mt-6 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-muted" aria-label="Also try">
            {TIPS.map((t) => {
              const Icon = t.icon;
              return (
                <li key={t.label} className="inline-flex items-center gap-1.5">
                  <Icon className="size-3.5 text-accent" aria-hidden="true" />
                  <span>
                    <span className="font-medium text-text">{t.label}</span> {t.detail}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <div className="mx-auto mt-9 max-w-sm rounded-theme-lg border-theme bg-surface p-5 text-left shadow-theme-sm">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <KeyRound className="size-4 text-accent" aria-hidden="true" />
            Add a free key to start
          </p>
          <p className="mt-1 text-sm text-muted">Gemini or Groq take about a minute. The setup page shows exactly where to click.</p>
          <Link href="/setup" className={`${buttonPrimary} mt-4 w-full`}>
            Add your first free key
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
      )}
    </div>
  );
}
