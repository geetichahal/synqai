/**
 * Cleans an error report before it is sent or stored, so it can never carry
 * an API key, a token, an email address or a piece of someone's chat.
 * Used in the browser (before sending) and again on the server (before saving).
 */

export const LIMITS = { name: 80, message: 500, stack: 4000, path: 200, userAgent: 200 } as const;

const KEY_PATTERNS: RegExp[] = [
  /AIza[0-9A-Za-z_-]{20,}/g, // Google
  /sk-ant-[A-Za-z0-9_-]{16,}/g, // Anthropic
  /sk-or-[A-Za-z0-9_-]{16,}/g, // OpenRouter
  /sk-[A-Za-z0-9_-]{16,}/g, // OpenAI and similar
  /gsk_[A-Za-z0-9]{16,}/g, // Groq
  /csk-[A-Za-z0-9]{16,}/g, // Cerebras
  /nvapi-[A-Za-z0-9_-]{16,}/g, // NVIDIA
];

/** Removes secrets and personal text from one string, then shortens it. */
export function scrubText(text: string | undefined | null, max: number): string {
  if (!text) return "";
  let s = String(text);
  for (const p of KEY_PATTERNS) s = s.replace(p, "[key]");
  s = s
    .replace(/\b(Bearer|Basic)\s+[^\s"',]+/gi, "$1 [token]")
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[email]")
    // Web addresses keep their path but lose ?query and #hash (they can hold ids or text).
    .replace(/(https?:\/\/[^\s?#"'<>]+)[?#][^\s"'<>)]*/g, "$1")
    // Long quoted text is most likely user content (e.g. a JSON parse error quoting the input).
    .replace(/(["'`])[^"'`\n]{40,}\1/g, "$1[text]$1")
    // Any other long unbroken token could be a secret.
    .replace(/[A-Za-z0-9_-]{40,}/g, "[token]");
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/** A path without its query string or hash. */
export function scrubPath(path: string | undefined | null): string {
  if (!path) return "";
  return scrubText(String(path).split(/[?#]/)[0], LIMITS.path);
}

/** The same error with different numbers or ids groups together. */
export function normalizeMessage(message: string): string {
  return message
    .replace(/0x[0-9a-f]+/gi, "#")
    .replace(/\b[0-9a-f]{8,}\b/gi, "#")
    .replace(/\d+/g, "#")
    .trim();
}

const IGNORED: RegExp[] = [
  /^Script error\.?$/i, // cross-origin script, no details
  /ResizeObserver loop/i, // harmless browser warning
  /AbortError|aborted/i, // the user pressed Stop
  /^(TypeError: )?(Failed to fetch|Load failed|NetworkError when attempting to fetch resource\.?)$/i, // offline
  /ChunkLoadError|Loading chunk [\w-]+ failed/i, // an old tab after a new deploy; a reload fixes it
];

/** Noise that isn't a bug in SynqAI: browser extensions, being offline, pressing Stop. */
export function shouldIgnore(report: { message?: string; stack?: string }): boolean {
  const message = (report.message ?? "").trim();
  if (!message) return true;
  if (IGNORED.some((p) => p.test(message))) return true;
  const stack = report.stack ?? "";
  if (/(chrome|moz|safari(-web)?)-extension:\/\//.test(stack) && !/\/_next\//.test(stack)) return true;
  return false;
}
