"use client";
/**
 * The signed-in app's frame: a sidebar on desktop, a top bar with a menu on
 * phones. It also guards every app page: nothing shows until the account has
 * loaded, and a signed-out visitor is sent to log in (then brought back).
 */
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo, SyncMark } from "@/components/Logo";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import { buttonPrimary, Spinner } from "@/components/ui";
import { reload, signOut, useAccount, type SaveState } from "@/lib/client/account";
import { ChatList } from "./ChatList";

const icon = (d: string) => (
  <svg viewBox="0 0 20 20" className="size-[18px] shrink-0" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);

const NAV = [
  { href: "/chat", label: "Chat", icon: icon("M4 5.5A1.5 1.5 0 015.5 4h9A1.5 1.5 0 0116 5.5v6a1.5 1.5 0 01-1.5 1.5H9l-3.5 3v-3h0A1.5 1.5 0 014 11.5z") },
  { href: "/dashboard", label: "Usage", icon: icon("M4 16V9M8 16V5M12 16v-5M16 16V7") },
  { href: "/leaderboard", label: "Leaderboard", icon: icon("M6.5 3.5h7v4a3.5 3.5 0 01-7 0zM10 11v3M7 16.5h6M6.5 5H4v1a2.5 2.5 0 002.6 2.5M13.5 5H16v1a2.5 2.5 0 01-2.6 2.5") },
  { href: "/memory", label: "Memory", icon: icon("M6 3.5h8a1 1 0 011 1V17l-5-3-5 3V4.5a1 1 0 011-1z") },
  { href: "/setup", label: "API keys", icon: icon("M12.5 3.5a4 4 0 00-3.8 5.3L3.5 14v2.5H6V15h1.5v-1.5H9l1.2-1.2a4 4 0 102.3-8.8zM13.5 6.5h.01") },
  { href: "/settings", label: "Settings", icon: icon("M10 12.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM16.2 11.6l1.3 1-1.5 2.6-1.6-.5a6 6 0 01-1.6.9L12.5 18h-3l-.3-1.4a6 6 0 01-1.6-.9l-1.6.5-1.5-2.6 1.3-1a6 6 0 010-1.8l-1.3-1L6 7.2l1.6.5a6 6 0 011.6-.9L9.5 5h3l.3 1.4a6 6 0 011.6.9l1.6-.5 1.5 2.6-1.3 1a6 6 0 010 1.8z") },
];

const SAVE_LABEL: Record<SaveState, string> = { saved: "All changes saved", saving: "Saving…", offline: "Offline: will save when back" };

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="flex flex-col gap-0.5">
      {NAV.map((n) => {
        const active = path === n.href;
        return (
          <Link
            key={n.href}
            href={n.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={`flex h-9 items-center gap-3 rounded-lg px-2.5 text-sm transition ${
              active ? "bg-surface-2 font-medium text-text" : "text-muted hover:bg-surface-2/70 hover:text-text"
            }`}
          >
            <span className={active ? "text-accent" : ""}>{n.icon}</span>
            {n.label}
          </Link>
        );
      })}
    </nav>
  );
}

function AccountBox() {
  const { user, save } = useAccount();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  if (!user) return null;
  const initial = (user.name || user.email).trim().charAt(0).toUpperCase();
  return (
    <div className="border-t-[length:var(--border-width)] border-line pt-3">
      <div className="flex items-center gap-3 px-1">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-sm font-semibold text-accent" aria-hidden="true">
          {initial}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{user.name}</p>
          <p className="truncate text-xs text-muted">{user.email}</p>
        </div>
      </div>
      <p className="mt-2.5 flex items-center gap-1.5 px-1 text-xs text-muted" role="status" aria-live="polite">
        <span className={`size-1.5 rounded-full ${save === "saved" ? "bg-ok" : save === "saving" ? "bg-accent" : "bg-warn"}`} />
        {SAVE_LABEL[save]}
      </p>
      <div className="mt-2 flex items-center justify-between">
        <ThemeSwitcher withLabel />
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await signOut();
            router.replace("/login");
          }}
          className="inline-flex h-9 items-center gap-2 rounded-lg px-2 text-sm text-muted transition hover:bg-surface-2 hover:text-text"
        >
          {busy ? <Spinner /> : icon("M8 4H5.5A1.5 1.5 0 004 5.5v9A1.5 1.5 0 005.5 16H8M12.5 13.5L16 10l-3.5-3.5M16 10H8")}
          Log out
        </button>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { status } = useAccount();
  const path = usePathname();
  const router = useRouter();
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    if (status === "signed-out") {
      const next = encodeURIComponent(path + window.location.search + window.location.hash);
      router.replace(`/login?next=${next}`);
    }
  }, [status, path, router]);

  // Close the phone menu on Escape.
  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menu]);

  if (status !== "ready") {
    return (
      <div className="flex min-h-dvh flex-1 items-center justify-center p-6" role="status" aria-live="polite">
        {status === "error" ? (
          <div className="max-w-sm text-center">
            <SyncMark className="mx-auto size-9" />
            <p className="mt-4 font-medium">Couldn&apos;t reach SynqAI</p>
            <p className="mt-1 text-sm text-muted">Check your internet connection, then try again.</p>
            <button className={`${buttonPrimary} mt-5`} onClick={() => void reload()}>
              Try again
            </button>
          </div>
        ) : (
          <span className="flex items-center gap-3 text-sm text-muted">
            <Spinner className="size-5 text-accent" />
            {status === "loading" ? "Loading your workspace…" : "Taking you to log in…"}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-dvh">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r-[length:var(--border-width)] border-line bg-surface px-3 py-4 md:flex">
        <Link href="/" className="mb-5 px-1.5" aria-label="SynqAI home">
          <Logo />
        </Link>
        <NavList />
        <ChatList />
        <AccountBox />
      </aside>

      {/* Phone top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b-[length:var(--border-width)] border-line bg-bg/90 px-3 backdrop-blur md:hidden">
        <Link href="/" aria-label="SynqAI home">
          <Logo />
        </Link>
        <button
          type="button"
          aria-label="Open menu"
          aria-expanded={menu}
          onClick={() => setMenu(true)}
          className="inline-flex size-10 items-center justify-center rounded-lg text-muted hover:bg-surface-2 hover:text-text"
        >
          {icon("M3.5 6h13M3.5 10h13M3.5 14h13")}
        </button>
      </header>

      {menu && (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button aria-label="Close menu" className="absolute inset-0 bg-black/40" onClick={() => setMenu(false)} />
          <div className="animate-rise absolute inset-y-0 right-0 flex w-72 max-w-[85vw] flex-col bg-surface px-3 py-4 shadow-theme">
            <div className="mb-4 flex items-center justify-between px-1">
              <Logo />
              <button aria-label="Close menu" onClick={() => setMenu(false)} className="inline-flex size-9 items-center justify-center rounded-lg text-muted hover:bg-surface-2">
                {icon("M5 5l10 10M15 5L5 15")}
              </button>
            </div>
            <NavList onNavigate={() => setMenu(false)} />
            <ChatList onNavigate={() => setMenu(false)} />
            <AccountBox />
          </div>
        </div>
      )}

      <div className="md:pl-60">{children}</div>
    </div>
  );
}
