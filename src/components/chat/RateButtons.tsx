"use client";
/** 👍 / 👎 on an answer. Votes feed the model leaderboard; pressing the same one again removes it. */
import { ThumbsDown, ThumbsUp } from "lucide-react";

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
            className={`rounded-md p-1.5 transition hover:bg-surface-2 hover:text-text ${
              on ? (v === 1 ? "text-ok" : "text-danger") : "text-muted"
            }`}
          >
            {v === 1 ? (
              <ThumbsUp className="size-4" fill={on ? "currentColor" : "none"} fillOpacity={0.2} aria-hidden="true" />
            ) : (
              <ThumbsDown className="size-4" fill={on ? "currentColor" : "none"} fillOpacity={0.2} aria-hidden="true" />
            )}
          </button>
        );
      })}
    </span>
  );
}
