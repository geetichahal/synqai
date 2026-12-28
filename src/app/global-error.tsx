"use client";
/**
 * Shown when even the root layout crashes. It replaces the whole document, so
 * it brings its own minimal styles (the app's stylesheet isn't loaded here).
 */
import { useEffect } from "react";
import { reportError } from "@/lib/client/report-error";

const CSS = `
  :root { color-scheme: light dark; --bg:#f8fafc; --text:#0f172a; --muted:#64748b; --accent:#0f766e; --on:#fff; }
  @media (prefers-color-scheme: dark) { :root { --bg:#090d10; --text:#e6edf0; --muted:#94a3b8; --accent:#2dd4bf; --on:#042f2e; } }
  body { margin:0; min-height:100dvh; display:grid; place-items:center; background:var(--bg); color:var(--text);
         font: 15px/1.6 system-ui, -apple-system, "Segoe UI", sans-serif; padding: 24px; }
  main { max-width: 22rem; text-align:center; }
  h1 { font-size: 22px; margin: 0 0 8px; }
  p { color: var(--muted); margin: 0 0 20px; }
  button { font: inherit; font-weight: 600; border: 0; border-radius: 8px; padding: 10px 18px; background: var(--accent); color: var(--on); cursor: pointer; }
`;

export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = typeof error === "object" && error && "digest" in error ? String(error.digest) : "";
  useEffect(() => {
    if (!digest) reportError(error);
  }, [error, digest]);

  return (
    <html lang="en">
      <body>
        <title>Something went wrong · SynqAI</title>
        <style>{CSS}</style>
        <main>
          <h1>Something went wrong</h1>
          <p>SynqAI hit an error and it&apos;s been reported. Your chats and keys are safe.</p>
          <button type="button" onClick={() => retry()}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
