"use client";
/**
 * A simulated SynqAI chat for the landing page. No AI is called: answers are
 * scripted, and the quota bars drain on their own (or when you click "Use up"),
 * so a visitor can watch the switch happen.
 */
import { ArrowLeftRight, Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useReducer, useRef, useState, useSyncExternalStore } from "react";
import { SyncNodes, type SyncState } from "@/components/SyncNodes";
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
  const allOut = last.by === -1;
  // The signature animation follows the demo: hopping while it hands over, a pulse while it writes.
  const sync: SyncState = allOut ? "error" : typing ? (last.skipped.length > 0 && typed.chars < 40 ? "switching" : "processing") : "idle";
  const status = allOut
    ? "Every free model used up"
    : typing
      ? last.skipped.length > 0 && typed.chars < 40
        ? `Handing over to ${short(state.models[last.by].name)}…`
        : `${short(state.models[last.by].name)} is answering`
      : `Ready · ${short(state.models[last.by].name)}`;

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
    <div className="animate-rise overflow-hidden rounded-theme-lg border-theme bg-surface shadow-theme-lg">
      <div className="flex items-center gap-2.5 border-b-[length:var(--border-width)] border-line px-4 py-3">
        <SyncNodes state={sync} className="size-6 shrink-0" />
        <span key={status} className="animate-fade min-w-0 truncate text-sm font-medium">
          {status}
        </span>
        <span className="ml-auto shrink-0 rounded-full border-theme px-2 py-0.5 text-[11px] font-medium text-muted">Simulated demo</span>
      </div>

      <ul className="grid grid-cols-3 gap-2 px-4 pt-3" aria-label="Free quota left">
        {state.models.map((m, i) => {
          const active = last.by === i;
          const out = m.left === 0;
          return (
            <li
              key={m.name}
              className={`rounded-theme border p-2.5 transition-all duration-500 ease-theme ${
                active ? "border-accent/50 bg-accent-soft shadow-theme-sm" : out ? "border-line opacity-60" : "border-line"
              }`}
            >
              <p className="flex items-center gap-1.5 truncate text-[11px] font-semibold" title={m.name}>
                <span
                  className={`size-1.5 shrink-0 rounded-full transition-colors duration-500 ${active ? "bg-accent" : out ? "bg-warn" : "bg-line-strong"}`}
                  aria-hidden="true"
                />
                <span className="truncate">{short(m.name)}</span>
              </p>
              <div
                className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-3"
                role="meter"
                aria-label={`${m.name} free quota left`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(m.left * 100)}
              >
                <div
                  className="bar-ease h-full rounded-full"
                  style={{ width: `${m.left * 100}%`, background: m.left > 0.34 ? "var(--accent-2)" : m.left > 0 ? "var(--warn)" : "transparent" }}
                />
              </div>
              <button
                type="button"
                onClick={() => dispatch({ type: "drain", index: i })}
                disabled={m.left === 0}
                className="mt-1.5 text-[10px] font-medium text-muted underline-offset-2 enabled:hover:text-text enabled:hover:underline disabled:text-warn"
              >
                {out ? "Used up" : active ? "Answering · use it up" : "Use it up"}
              </button>
            </li>
          );
        })}
      </ul>

      <div ref={chatRef} className="mt-3 h-72 space-y-4 overflow-y-auto px-4 pb-4 text-sm sm:h-80" aria-live="polite">
        {state.turns.slice(-3).map((t, k, shown) => {
          const index = state.turns.length - shown.length + k;
          const isLast = index === lastIndex;
          const text = isLast && typed.turn === index ? t.answer.slice(0, typed.chars) : t.answer;
          return (
            <div key={index} className="animate-rise space-y-2">
              <p
                className="ml-auto w-fit max-w-[85%] rounded-theme-lg rounded-br-sm border border-accent/10 px-3 py-2 text-text"
                style={{ background: "var(--user-bubble)" }}
              >
                {t.question}
              </p>
              {t.skipped.map((s) => (
                <p key={s} className="animate-fade flex items-center gap-1.5 text-xs text-muted">
                  <ArrowLeftRight className="size-3.5 shrink-0 text-accent" aria-hidden="true" />
                  <span>
                    <span className="font-medium text-text">{short(state.models[s].name)}</span> is out of free quota.
                    {t.by >= 0 && ` Switched to ${short(state.models[t.by].name)}.`}
                  </span>
                </p>
              ))}
              {t.by === -1 ? (
                <p className="rounded-theme-lg border border-warn/30 bg-warn/10 px-3 py-2 text-text">
                  Every free model is used up for now. SynqAI shows when the first one is back, or asks before using a paid model.
                </p>
              ) : (
                <div>
                  <p className="mb-1 inline-flex items-center gap-1.5 rounded-full border-theme px-2 py-0.5 text-[11px] font-medium">
                    <span className="size-1.5 rounded-full bg-ok" aria-hidden="true" />
                    {state.models[t.by].name}
                  </p>
                  <p className={`leading-relaxed ${isLast && typing ? "caret" : ""}`}>{text}</p>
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
          className="h-8 rounded-lg bg-accent px-3.5 text-xs font-semibold text-on-accent transition enabled:hover:bg-accent-hover disabled:opacity-50"
        >
          {last.by === -1 ? "Start a new day" : "Ask the next question"}
        </button>
        <button
          type="button"
          onClick={() => dispatch({ type: "refill" })}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-muted transition hover:bg-surface-2 hover:text-text"
        >
          <RotateCcw className="size-3.5" aria-hidden="true" />
          Refill quotas
        </button>
        {!still && (
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            aria-pressed={!playing}
            className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-muted transition hover:bg-surface-2 hover:text-text"
          >
            {playing ? <Pause className="size-3.5" aria-hidden="true" /> : <Play className="size-3.5" aria-hidden="true" />}
            {playing ? "Pause" : "Play"}
          </button>
        )}
      </div>
    </div>
  );
}

/** "Llama 3.3 70B (Groq)" → "Llama 3.3 70B". */
function short(name: string): string {
  return name.replace(/ \(.*\)$/, "");
}
