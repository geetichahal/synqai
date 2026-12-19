"use client";
/**
 * The signed-in app's frame: a sidebar on desktop (collapsible to an icon
 * rail), a top bar with a menu on phones. It also guards every app page:
 * nothing shows until the account has loaded, and a signed-out visitor is
 * sent to log in (then brought back).
 */
import { Bookmark, ChartColumn, KeyRound, LogOut, Menu, MessageSquare, PanelLeftClose, PanelLeftOpen, Plus, Settings, Trophy, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Logo, SyncMark } from "@/components/Logo";
import { SyncNodes } from "@/components/SyncNodes";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import { buttonPrimary, iconButton, Spinner } from "@/components/ui";
import { reload, signOut, useAccount, type SaveState } from "@/lib/client/account";
import { newChat, useChatBusy } from "@/lib/client/chats";
import { ChatList } from "./ChatList";

const NAV: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/chat", label: "Chat", icon: MessageSquare },
  { href: "/dashboard", label: "Usage", icon: ChartColumn },
  { href: "/leaderboard", label: "Leaderboard", icon: Trophy },
  { href: "/memory", label: "Memory", icon: Bookmark },
  { href: "/setup", label: "API keys", icon: KeyRound },
  { href: "/settings", label: "Settings", icon: Settings },
];

const SAVE_LABEL: Record<SaveState, string> = { saved: "All changes saved", saving: "Saving…", offline: "Offline: will save when back" };

// ---------- Collapsed sidebar (a per-device preference, kept in this browser only) ----------

const COLLAPSE_KEY = "synqai:sidebar-collapsed";
const collapseListeners = new Set<() => void>();
function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === "1";
  } catch {
    return false;
  }
}
function setCollapsed(value: boolean) {
  try {
    if (value) localStorage.setItem(COLLAPSE_KEY, "1");
    else localStorage.removeItem(COLLAPSE_KEY);
  } catch {
    // storage blocked: the choice lasts until reload
  }
  collapseListeners.forEach((l) => l());
}
function useCollapsed(): boolean {
  return useSyncExternalStore(
    (l) => {
      collapseListeners.add(l);
      return () => collapseListeners.delete(l);
    },
    readCollapsed,
    () => false,
  );
}

// ---------- Pieces ----------

function NavList({ onNavigate, collapsed }: { onNavigate?: () => void; collapsed?: boolean }) {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="flex flex-col gap-0.5">
      {NAV.map((n) => {
        const active = path === n.href;
        const Icon = n.icon;
        return (
          <Link
            key={n.href}
            href={n.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            aria-label={collapsed ? n.label : undefined}
            title={collapsed ? n.label : undefined}
            className={`flex h-9 items-center gap-3 rounded-lg text-sm transition ${collapsed ? "justify-center px-0" : "px-2.5"} ${
              active ? "bg-surface-2 font-medium text-text" : "text-muted hover:bg-surface-2/70 hover:text-text"
            }`}
          >
            <Icon className={`size-[18px] shrink-0 ${active ? "text-accent" : ""}`} strokeWidth={active ? 2.1 : 1.8} aria-hidden="true" />
            {!collapsed && n.label}
          </Link>
        );
      })}
    </nav>
  );
}

function AccountBox({ collapsed }: { collapsed?: boolean }) {
  const { user, save } = useAccount();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  if (!user) return null;
  const initial = (user.name || user.email).trim().charAt(0).toUpperCase();
  const logOut = async () => {
    setBusy(true);
    await signOut();
    router.replace("/login");
  };
  const saveDot = <span className={`size-1.5 shrink-0 rounded-full ${save === "saved" ? "bg-ok" : save === "saving" ? "bg-accent" : "bg-warn"}`} />;

  if (collapsed) {
    return (
      <div className="flex flex-col items-center gap-1 border-t-[length:var(--border-width)] border-line pt-3">
        <span
          className="relative flex size-8 items-center justify-center rounded-full bg-accent-soft text-sm font-semibold text-accent"
          title={`${user.name} · ${SAVE_LABEL[save]}`}
          aria-label={`${user.name}. ${SAVE_LABEL[save]}`}
          role="status"
        >
          {initial}
          <span className="absolute -bottom-0.5 -right-0.5 rounded-full bg-surface p-0.5">{saveDot}</span>
        </span>
        <ThemeSwitcher />
        <button type="button" disabled={busy} onClick={logOut} aria-label="Log out" title="Log out" className={iconButton}>
          {busy ? <Spinner /> : <LogOut className="size-[18px]" aria-hidden="true" />}
        </button>
      </div>
    );
  }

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
        {saveDot}
        {SAVE_LABEL[save]}
      </p>
      <div className="mt-2 flex items-center justify-between">
        <ThemeSwitcher withLabel />
        <button
          type="button"
          disabled={busy}
          onClick={logOut}
          className="inline-flex h-9 items-center gap-2 rounded-lg px-2 text-sm text-muted transition hover:bg-surface-2 hover:text-text"
        >
          {busy ? <Spinner /> : <LogOut className="size-[18px]" aria-hidden="true" />}
          Log out
        </button>
      </div>
    </div>
  );
}

function CollapsedNewChat() {
  const busy = useChatBusy();
  const path = usePathname();
  const router = useRouter();
  return (
    <button
      type="button"
      disabled={busy}
      aria-label="New chat"
      title={busy ? "Wait for the answer to finish, or press Stop" : "New chat"}
      onClick={() => {
        newChat();
        if (path !== "/chat") router.push("/chat");
      }}
      className={`${iconButton} mx-auto mt-5 border-theme bg-surface text-accent shadow-theme-sm`}
    >
      <Plus className="size-[18px]" aria-hidden="true" />
    </button>
  );
}

// ---------- The frame ----------

export function AppShell({ children }: { children: React.ReactNode }) {
  const { status } = useAccount();
  const path = usePathname();
  const router = useRouter();
  const [menu, setMenu] = useState(false);
  const collapsed = useCollapsed();

  useEffect(() => {
    if (status === "signed-out") {
      const next = encodeURIComponent(path + window.location.search + window.location.hash);
      router.replace(`/login?next=${next}`);
    }
  }, [status, path, router]);

  // Close the phone menu on Escape; Ctrl/⌘ B folds the desktop sidebar.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenu(false);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        setCollapsed(!readCollapsed());
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (status !== "ready") {
    return (
      <div className="flex min-h-dvh flex-1 items-center justify-center p-6" role="status" aria-live="polite">
        {status === "error" ? (
          <div className="max-w-sm text-center">
            <SyncNodes state="error" className="mx-auto size-12" />
            <p className="mt-4 font-medium">Couldn&apos;t reach SynqAI</p>
            <p className="mt-1 text-sm text-muted">Check your internet connection, then try again.</p>
            <button className={`${buttonPrimary} mt-5`} onClick={() => void reload()}>
              Try again
            </button>
          </div>
        ) : (
          <span className="flex flex-col items-center gap-3 text-sm text-muted">
            <SyncNodes state="processing" className="size-12" />
            {status === "loading" ? "Loading your workspace…" : "Taking you to log in…"}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-dvh" style={{ "--sidebar-w": collapsed ? "4.25rem" : "16rem" } as React.CSSProperties}>
      {/* Desktop sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-30 hidden w-[var(--sidebar-w)] flex-col border-r-[length:var(--border-width)] border-line bg-surface py-4 transition-[width] duration-200 ease-theme md:flex ${
          collapsed ? "px-2" : "px-3"
        }`}
      >
        <div className={`mb-5 flex items-center ${collapsed ? "flex-col gap-3" : "justify-between pl-1.5"}`}>
          <Link href="/" aria-label="SynqAI home">
            {collapsed ? <SyncMark className="size-8" /> : <Logo />}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={`${collapsed ? "Expand" : "Collapse"} sidebar (Ctrl/⌘ B)`}
            className={iconButton}
          >
            {collapsed ? <PanelLeftOpen className="size-[18px]" aria-hidden="true" /> : <PanelLeftClose className="size-[18px]" aria-hidden="true" />}
          </button>
        </div>
        <NavList collapsed={collapsed} />
        {collapsed ? (
          <>
            <CollapsedNewChat />
            <div className="flex-1" />
          </>
        ) : (
          <ChatList />
        )}
        <AccountBox collapsed={collapsed} />
      </aside>

      {/* Phone top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b-[length:var(--border-width)] border-line bg-bg px-3 md:hidden">
        <Link href="/" aria-label="SynqAI home">
          <Logo />
        </Link>
        <button type="button" aria-label="Open menu" aria-expanded={menu} onClick={() => setMenu(true)} className={`${iconButton} size-10`}>
          <Menu className="size-5" aria-hidden="true" />
        </button>
      </header>

      {menu && (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button aria-label="Close menu" className="absolute inset-0 bg-black/50" onClick={() => setMenu(false)} />
          <div className="animate-rise absolute inset-y-0 right-0 flex w-80 max-w-[86vw] flex-col bg-surface px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 shadow-theme-lg">
            <div className="mb-4 flex items-center justify-between px-1">
              <Logo />
              <button aria-label="Close menu" onClick={() => setMenu(false)} className={iconButton}>
                <X className="size-5" aria-hidden="true" />
              </button>
            </div>
            <NavList onNavigate={() => setMenu(false)} />
            <ChatList onNavigate={() => setMenu(false)} />
            <AccountBox />
          </div>
        </div>
      )}

      <div className="transition-[padding] duration-200 ease-theme md:pl-[var(--sidebar-w)]">{children}</div>
    </div>
  );
}
