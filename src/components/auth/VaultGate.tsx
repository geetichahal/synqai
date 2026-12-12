"use client";
/**
 * Guards the app's pages: with a password set, nothing shows until the student
 * logs in. A first visit goes to sign-up (which also offers "use without a password").
 */
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { SyncMark } from "@/components/Logo";
import { reloadTo, useVault } from "@/lib/client/vault";

export function VaultGate({ children }: { children: React.ReactNode }) {
  const { status } = useVault();
  const path = usePathname();

  useEffect(() => {
    const next = encodeURIComponent(path + window.location.search + window.location.hash);
    // A full load, not a client-side move, so no hidden page keeps decrypted data.
    if (status === "locked") reloadTo(`/login?next=${next}`);
    else if (status === "none") reloadTo(`/signup?next=${next}`);
  }, [status, path]);

  if (status === "open" || status === "skipped") return <>{children}</>;
  return (
    <div className="flex min-h-dvh flex-1 items-center justify-center" role="status" aria-live="polite">
      <span className="flex items-center gap-3 text-muted">
        <SyncMark spinning />
        {status === "loading" ? "Opening SynqAI…" : "Taking you to log in…"}
      </span>
    </div>
  );
}
