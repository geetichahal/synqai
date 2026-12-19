/**
 * Light and dark. The choice is saved in localStorage; until the student picks
 * one, the theme follows the device.
 *
 * THEME_INIT_SCRIPT runs in <head> before the page paints, so there is never
 * a flash of the wrong theme.
 */
export const THEMES = [
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

export const THEME_KEY = "synqai:theme";

/** Background of each theme, for the phone's status bar (<meta name="theme-color">). */
export const THEME_BAR: Record<ThemeId, string> = { light: "#f7f7f8", dark: "#0b0b0d" };

export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_KEY}");if(t==="midnight")t="dark";if(t==="cloud"||t==="pop")t="light";if(t!=="light"&&t!=="dark"){t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}document.documentElement.dataset.theme=t;var m=document.createElement("meta");m.name="theme-color";m.content=${JSON.stringify(THEME_BAR)}[t];document.head.appendChild(m)}catch(e){}})()`;

export function currentTheme(): ThemeId {
  const t = document.documentElement.dataset.theme;
  return THEMES.some((x) => x.id === t) ? (t as ThemeId) : "light";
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
