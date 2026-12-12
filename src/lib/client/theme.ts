/**
 * Themes. The choice is saved in localStorage. On the first visit the theme
 * follows the device: dark devices get Midnight, light ones get Cloud.
 *
 * THEME_INIT_SCRIPT runs in <head> before the page paints, so there is never
 * a flash of the wrong theme.
 */
export const THEMES = [
  { id: "midnight", label: "Midnight", hint: "Dark & electric" },
  { id: "cloud", label: "Cloud", hint: "Light & calm" },
  { id: "pop", label: "Pop", hint: "Bold & playful" },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

export const THEME_KEY = "synqai:theme";

/** Background of each theme, for the phone's status bar (<meta name="theme-color">). */
export const THEME_BAR: Record<ThemeId, string> = { midnight: "#07070d", cloud: "#f5f7fb", pop: "#fff4dc" };

export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_KEY}");if(t!=="midnight"&&t!=="cloud"&&t!=="pop"){t=matchMedia("(prefers-color-scheme: light)").matches?"cloud":"midnight"}document.documentElement.dataset.theme=t;var m=document.createElement("meta");m.name="theme-color";m.content=${JSON.stringify(THEME_BAR)}[t];document.head.appendChild(m)}catch(e){}})()`;

export function currentTheme(): ThemeId {
  const t = document.documentElement.dataset.theme;
  return THEMES.some((x) => x.id === t) ? (t as ThemeId) : "midnight";
}

export function applyTheme(theme: ThemeId): void {
  const root = document.documentElement;
  root.classList.add("theme-transition");
  root.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_BAR[theme]);
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Private mode: the theme still applies for this visit.
  }
  window.setTimeout(() => root.classList.remove("theme-transition"), 350);
  window.dispatchEvent(new Event("synqai:theme"));
}

export function subscribeTheme(listener: () => void): () => void {
  window.addEventListener("synqai:theme", listener);
  return () => window.removeEventListener("synqai:theme", listener);
}
