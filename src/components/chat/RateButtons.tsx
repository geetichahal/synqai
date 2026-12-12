"use client";
/** 👍 / 👎 on an answer. Votes feed the model leaderboard; pressing the same one again removes it. */

const THUMB = "M7 9.5V17H4.5a1 1 0 01-1-1v-5.5a1 1 0 011-1H7zm0 0l3-6a2 2 0 012 2v3h3.6a1.5 1.5 0 011.47 1.8l-1.2 6A1.5 1.5 0 0114.4 17H7";

export function RateButtons({ rating, onRate, model }: { rating?: 1 | -1; onRate: (value: 1 | -1) => void; model: string }) {
  return (
    <span className="inline-flex items-center gap-0.5" role="group" aria-label={`Rate this answer from ${model}`}>
      {([1, -1] as const).map((v) => {
        const on = rating === v;
        return (
          <button
            key={v}
            type="button"
            onClick={() => onRate(v)}
            aria-pressed={on}
            aria-label={v === 1 ? "Good answer" : "Bad answer"}
            title={v === 1 ? "Good answer" : "Bad answer"}
            className={`rounded-full p-1.5 transition hover:bg-surface-2 hover:text-text ${
              on ? (v === 1 ? "text-ok" : "text-danger") : "text-muted"
            }`}
          >
            <svg viewBox="0 0 20 20" className={`size-4 ${v === -1 ? "rotate-180" : ""}`} aria-hidden="true">
              <path d={THUMB} fill={on ? "currentColor" : "none"} fillOpacity={on ? 0.25 : 0} stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
            </svg>
          </button>
        );
      })}
    </span>
  );
}
