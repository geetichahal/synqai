"use client";
/** Small shared pieces for the setup and settings pages. */
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { NavLinks } from "@/components/NavLinks";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";

export function PageShell({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-20 border-b-[length:var(--border-width)] border-line bg-bg/80 backdrop-blur-md">
        <div className={`mx-auto flex items-center gap-1.5 px-3 py-3 sm:gap-3 sm:px-4 ${wide ? "max-w-5xl" : "max-w-4xl"}`}>
          <Link href="/chat" aria-label="SynqAI chat">
            <Logo />
          </Link>
          <div className="flex-1" />
          <ThemeSwitcher />
          <NavLinks />
          <Link
            href="/chat"
            className="rounded-full border-theme bg-surface px-3 py-1.5 text-sm font-medium shadow-theme transition hover:shadow-glow"
          >
            Chat →
          </Link>
        </div>
      </header>
      <main className={`mx-auto w-full flex-1 px-4 py-8 ${wide ? "max-w-5xl" : "max-w-3xl"}`}>{children}</main>
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 rounded-full border-theme transition ${checked ? "bg-accent" : "bg-surface-2"}`}
    >
      <span
        className={`absolute top-1/2 size-4 -translate-y-1/2 rounded-full bg-surface shadow transition-all duration-300 ease-theme ${
          checked ? "left-[calc(100%-1.25rem)]" : "left-1"
        }`}
      />
    </button>
  );
}

export function Badge({ tone, children }: { tone: "ok" | "warn" | "danger" | "muted" | "accent"; children: React.ReactNode }) {
  const tones = {
    ok: "text-ok",
    warn: "text-warn",
    danger: "text-danger",
    muted: "text-muted",
    accent: "text-accent",
  } as const;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border-theme bg-surface-2 px-2 py-0.5 text-[11px] font-semibold ${tones[tone]}`}>
      {children}
    </span>
  );
}

export const buttonPrimary =
  "rounded-[calc(var(--radius)-4px)] border-theme bg-accent px-4 py-2 text-sm font-semibold text-on-accent shadow-glow transition enabled:hover:brightness-110 disabled:opacity-50";
export const buttonSecondary =
  "rounded-[calc(var(--radius)-4px)] border-theme bg-surface-2 px-4 py-2 text-sm font-medium transition hover:brightness-95 disabled:opacity-50";
export const inputClass =
  "w-full rounded-[calc(var(--radius)-6px)] border-theme bg-surface-2 px-3 py-2 text-sm outline-none transition focus:shadow-glow";
