"use client";
/**
 * A simulated SynqAI chat for the landing page. No AI is called: answers are
 * scripted, and the quota bars drain on their own (or when you click "Use up"),
 * so a visitor can watch the switch happen.
 */
import { useEffect, useReducer, useRef, useState, useSyncExternalStore } from "react";
import { SyncMark } from "@/components/Logo";
import { modelLabel } from "@/lib/client/labels";
import { demoAsk, demoDrain, demoRefill, demoStart, type DemoState } from "@/lib/landing/landing";

const MODELS = [
  modelLabel("gemini", "gemini-3.5-flash-lite"),
  modelLabel("groq", "llama-3.3-70b-versatile"),
  modelLabel("nvidia", "nvidia/nemotron-3-ultra-550b-a55b"),
];
const AUTOPLAY_MS = 4200;
const TYPE_MS = 16;

type Action = { type: "ask" } | { type: "drain"; index: number } | { type: "refill" };

function reducer(state: DemoState, action: Action): DemoState {
  if (action.type === "ask") return demoAsk(state);
  if (action.type === "drain") return demoDrain(state, action.index);
  return demoRefill(state);
}

function subscribeMotion(cb: () => void) {
  const mq = matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function HeroDemo() {
  // Starts with one answered question, so the server-rendered page isn't empty.
  const [state, dispatch] = useReducer(reducer, MODELS, (names) => demoAsk(demoStart(names)));
  const [typed, setTyped] = useState<{ turn: number; chars: number }>({ turn: 0, chars: Infinity });
  const [playing, setPlaying] = useState(true);
  const still = useSyncExternalStore(subscribeMotion, reducedMotion, () => false);
  const chatRef = useRef<HTMLDivElement>(null);

  const lastIndex = state.turns.length - 1;
  const last = state.turns[lastIndex];
  const typing = typed.turn === lastIndex && typed.chars < last.answer.length;
  const autoplay = playing && !still;

  // Type out the newest answer.
  useEffect(() => {
    if (!typing) return;
    const id = window.setInterval(() => setTyped((t) => ({ ...t, chars: t.chars + 3 })), TYPE_MS);
    return () => window.clearInterval(id);
  }, [typing]);

  // Ask the next question by itself; after everything is used up, start a new day.
  useEffect(() => {
    if (!autoplay || typing) return;
    const id = window.setTimeout(() => ask(last.by === -1), AUTOPLAY_MS);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoplay, typing, lastIndex]);

  useEffect(() => {
    const el = chatRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lastIndex, typed.chars]);

  function ask(refillFirst = false) {
    if (refillFirst) dispatch({ type: "refill" });
    dispatch({ type: "ask" });
    setTyped({ turn: lastIndex + 1, chars: still ? Infinity : 0 });
  }

  return (
    <div className="rounded-theme border-theme bg-surface shadow-theme">
      <div className="flex items-center gap-2 border-b-[length:var(--border-width)] border-line px-4 py-2.5">
        <SyncMark className="size-5" spinning={typing} />
        <span className="text-sm font-semibold">SynqAI</span>
        <span className="ml-auto rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-muted">Simulated demo</span>
      </div>

      <ul className="grid grid-cols-3 gap-2 px-4 pt-3" aria-label="Free quota left">
        {state.models.map((m, i) => {
          const active = last.by === i;
          return (
            <li key={m.name} className={`rounded-[calc(var(--radius)-6px)] border-theme p-2 transition ${active ? "bg-surface-2 shadow-glow" : ""}`}>
              <p className="truncate text-[11px] font-semibold" title={m.name}>
                {m.name.replace(/ \(.*\)$/, "")}
              </p>
              <div
                className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-2"
                role="meter"
                aria-label={`${m.name} free quota left`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(m.left * 100)}
              >
                <div
                  className="h-full rounded-full transition-[width] duration-700 ease-theme"
                  style={{ width: `${m.left * 100}%`, background: m.left > 0.34 ? "var(--accent)" : m.left > 0 ? "var(--warn)" : "transparent" }}
                />
              </div>
              <button
                type="button"
                onClick={() => dispatch({ type: "drain", index: i })}
                disabled={m.left === 0}
                className="mt-1.5 text-[10px] font-medium text-muted underline-offset-2 enabled:hover:text-text enabled:hover:underline disabled:opacity-60"
              >
                {m.left === 0 ? "Used up" : "Use it up"}
              </button>
            </li>
          );
        })}
      </ul>

      <div ref={chatRef} className="mt-3 h-72 space-y-3 overflow-y-auto px-4 pb-3 text-sm sm:h-80" aria-live="polite">
        {state.turns.slice(-3).map((t, k, shown) => {
          const index = state.turns.length - shown.length + k;
          const isLast = index === lastIndex;
          const text = isLast && typed.turn === index ? t.answer.slice(0, typed.chars) : t.answer;
          return (
            <div key={index} className="animate-rise space-y-2">
              <p
                className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md border-theme px-3 py-2 text-on-accent"
                style={{ background: "var(--user-bubble)" }}
              >
                {t.question}
              </p>
              {t.skipped.map((s) => (
                <p key={s} className="text-xs text-warn">
                  ↪ {state.models[s].name} is out of free quota.{t.by >= 0 && ` Switched to ${state.models[t.by].name}.`}
                </p>
              ))}
              {t.by === -1 ? (
                <p className="rounded-2xl bg-surface-2 px-3 py-2 text-muted">
                  Every free model is used up for now. SynqAI shows when the first one is back, or asks before using a paid model.
                </p>
              ) : (
                <div>
                  <p className={`rounded-2xl rounded-bl-md bg-surface-2 px-3 py-2 ${isLast && typing ? "caret" : ""}`}>{text}</p>
                  <p className="mt-1 text-[11px] text-muted">Answered by {state.models[t.by].name}</p>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t-[length:var(--border-width)] border-line px-4 py-3">
        <button
          type="button"
          onClick={() => ask(last.by === -1)}
          disabled={typing}
          className="rounded-full border-theme bg-accent px-3.5 py-1.5 text-xs font-semibold text-on-accent transition enabled:hover:brightness-110 disabled:opacity-50"
        >
          {last.by === -1 ? "Start a new day" : "Ask the next question"}
        </button>
        <button
          type="button"
          onClick={() => dispatch({ type: "refill" })}
          className="rounded-full px-3 py-1.5 text-xs font-medium text-muted transition hover:bg-surface-2 hover:text-text"
        >
          Refill quotas
        </button>
        {!still && (
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            aria-pressed={!playing}
            className="ml-auto rounded-full px-3 py-1.5 text-xs font-medium text-muted transition hover:bg-surface-2 hover:text-text"
          >
            {playing ? "Pause" : "Play"}
          </button>
        )}
      </div>
    </div>
  );
}
