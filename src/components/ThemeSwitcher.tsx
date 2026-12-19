"use client";
/** Light / dark toggle. */
import { useSyncExternalStore } from "react";
import { applyTheme, currentTheme, subscribeTheme, type ThemeId } from "@/lib/client/theme";

export function ThemeSwitcher({ withLabel = false }: { withLabel?: boolean }) {
  const theme = useSyncExternalStore(subscribeTheme, currentTheme, () => "light" as ThemeId);
  const next: ThemeId = theme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      onClick={() => applyTheme(next)}
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
      className="inline-flex h-9 items-center gap-2 rounded-lg px-2 text-sm text-muted transition hover:bg-surface-2 hover:text-text"
    >
      <svg viewBox="0 0 20 20" className="size-[18px]" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
        {theme === "dark" ? (
          <>
            <circle cx="10" cy="10" r="3.5" />
            <path d="M10 2.5v1.5M10 16v1.5M2.5 10H4M16 10h1.5M4.7 4.7l1 1M14.3 14.3l1 1M4.7 15.3l1-1M14.3 5.7l1-1" />
          </>
        ) : (
          <path d="M16 12.2A6.5 6.5 0 017.8 4a6.5 6.5 0 108.2 8.2z" strokeLinejoin="round" />
        )}
      </svg>
      {withLabel && <span>{theme === "dark" ? "Light theme" : "Dark theme"}</span>}
    </button>
  );
}
