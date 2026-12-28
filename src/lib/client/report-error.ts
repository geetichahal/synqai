/**
 * Sends browser crashes to /api/errors. Production builds only, at most 10 per
 * page load, each kind once, scrubbed before it leaves the browser.
 */
import { LIMITS, normalizeMessage, scrubPath, scrubText, shouldIgnore } from "@/lib/errors/scrub";

const MAX_PER_PAGE = 10;
const sent = new Set<string>();

export function reportError(error: unknown): void {
  if (typeof window === "undefined" || process.env.NODE_ENV !== "production") return;
  if (sent.size >= MAX_PER_PAGE) return;
  const e = error instanceof Error ? error : new Error(typeof error === "string" ? error : "Non-error value thrown");
  const report = {
    name: scrubText(e.name, LIMITS.name),
    message: scrubText(e.message, LIMITS.message),
    stack: scrubText(e.stack, LIMITS.stack),
    path: scrubPath(window.location.pathname),
  };
  if (shouldIgnore(report)) return;
  const key = `${report.name}|${normalizeMessage(report.message)}`;
  if (sent.has(key)) return;
  sent.add(key);
  // keepalive: the report still goes out if the page is closing.
  void fetch("/api/errors", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(report),
    keepalive: true,
  }).catch(() => {});
}

let listening = false;

/** Catches errors nothing else caught: thrown in event handlers, timers and promises. */
export function listenForErrors(): void {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener("error", (ev) => reportError(ev.error ?? ev.message));
  window.addEventListener("unhandledrejection", (ev) => reportError(ev.reason));
}
