"use client";
/** Light / dark toggle. */
import { Moon, Sun } from "lucide-react";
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
      className="inline-flex h-9 min-w-9 items-center justify-center gap-2 rounded-lg px-2 text-sm text-muted transition hover:bg-surface-2 hover:text-text"
    >
      {theme === "dark" ? <Sun className="size-[18px]" aria-hidden="true" /> : <Moon className="size-[18px]" aria-hidden="true" />}
      {withLabel && <span>{theme === "dark" ? "Light theme" : "Dark theme"}</span>}
    </button>
  );
}
