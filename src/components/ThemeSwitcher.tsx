"use client";
import { useSyncExternalStore } from "react";
import { applyTheme, currentTheme, subscribeTheme, THEMES, type ThemeId } from "@/lib/client/theme";

// A tiny preview of each theme's background and accents.
const SWATCH: Record<ThemeId, [string, string, string]> = {
  midnight: ["#07070d", "#8b5cf6", "#22d3ee"],
  cloud: ["#f5f7fb", "#4f6bff", "#38bdf8"],
  pop: ["#fff4dc", "#ff3d7f", "#ffcc00"],
};

export function ThemeSwitcher() {
  const theme = useSyncExternalStore(subscribeTheme, currentTheme, () => "midnight" as ThemeId);

  return (
    <div role="radiogroup" aria-label="Theme" className="flex items-center gap-1 rounded-full bg-surface-2 p-1 border-theme">
      {THEMES.map((t) => {
        const [bg, a, b] = SWATCH[t.id];
        const active = t.id === theme;
        return (
          <button
            key={t.id}
            role="radio"
            aria-checked={active}
            title={`${t.label}: ${t.hint}`}
            onClick={() => applyTheme(t.id)}
            className={`flex items-center gap-1.5 rounded-full px-1.5 py-1 text-xs font-medium transition sm:px-2 ${
              active ? "bg-surface text-text shadow-theme" : "text-muted hover:text-text"
            }`}
          >
            <span
              className="size-3.5 rounded-full ring-1 ring-black/20"
              style={{ background: `conic-gradient(${a} 0 33%, ${b} 0 66%, ${bg} 0)` }}
            />
            <span className="hidden sm:inline">{t.label}</span>
          </button>
        );
      })}
    </div>
  );
}
