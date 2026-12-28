"use client";
/** Shown when a page crashes. Reports the crash and offers to try again. */
import { RotateCcw } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { SyncNodes } from "@/components/SyncNodes";
import { buttonPrimary, buttonSecondary } from "@/components/ui";
import { reportError } from "@/lib/client/report-error";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = typeof error === "object" && error && "digest" in error ? String(error.digest) : "";
  useEffect(() => {
    // Server errors (with a digest) were already saved by instrumentation.ts.
    if (!digest) reportError(error);
  }, [error, digest]);

  return (
    <main className="grid flex-1 place-items-center px-5 py-16">
      <div className="max-w-sm text-center">
        <div className="mx-auto grid size-14 place-items-center rounded-theme-lg border-theme bg-surface" aria-hidden="true">
          <SyncNodes state="error" className="size-9" />
        </div>
        <h1 className="mt-5 text-2xl font-semibold">Something went wrong</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          This page hit an error. It&apos;s been reported, and your chats and keys are safe. Trying again usually works.
        </p>
        {digest && <p className="mt-2 font-mono text-xs text-muted">Reference {digest}</p>}
        <div className="mt-6 flex justify-center gap-3">
          <button type="button" onClick={() => retry()} className={buttonPrimary}>
            <RotateCcw className="size-4" aria-hidden="true" />
            Try again
          </button>
          <Link href="/" className={buttonSecondary}>
            Home
          </Link>
        </div>
      </div>
    </main>
  );
}
