/** Header and footer for the public pages (landing, privacy). */
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import { buttonGhost, buttonPrimary } from "@/components/ui";

const NAV = [
  { href: "/#how", label: "How it works" },
  { href: "/#providers", label: "Models" },
  { href: "/privacy", label: "Privacy" },
  { href: "/#faq", label: "FAQ" },
];

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-20 border-b-[length:var(--border-width)] border-line bg-bg">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4 sm:gap-3">
        <Link href="/" aria-label="SynqAI home" className="mr-2">
          <Logo />
        </Link>
        <nav aria-label="Site" className="ml-4 hidden items-center gap-1 text-sm md:flex">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="rounded-lg px-3 py-1.5 text-muted transition hover:bg-surface-2 hover:text-text">
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="flex-1" />
        <ThemeSwitcher />
        <Link href="/login" className={`${buttonGhost} shrink-0 font-medium`}>
          Log in
        </Link>
        <Link href="/signup" className={`${buttonPrimary} !h-9 shrink-0 !px-3.5`}>
          Sign up
          <ArrowRight className="hidden size-4 sm:block" aria-hidden="true" />
        </Link>
      </div>
      {/* Phones: the section links as a scrollable row under the bar */}
      <nav aria-label="Site sections" className="flex gap-1 overflow-x-auto border-t-[length:var(--border-width)] border-line px-3 py-1.5 text-[13px] [scrollbar-width:none] md:hidden">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} className="shrink-0 rounded-md px-2.5 py-1 text-muted transition hover:bg-surface-2 hover:text-text">
            {n.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}

const FOOTER = [
  { href: "/signup", label: "Sign up" },
  { href: "/setup", label: "Add keys" },
  { href: "/chat", label: "Chat" },
  { href: "/dashboard", label: "Usage" },
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
];

export function SiteFooter() {
  return (
    <footer className="border-t-[length:var(--border-width)] border-line bg-surface">
      <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-10 text-sm text-muted sm:flex-row sm:items-center">
        <div>
          <Logo />
          <p className="mt-2 text-xs">Every free AI, one chat. Your keys and chats are private to your account.</p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-2 sm:ml-auto">
          {FOOTER.map((f) => (
            <Link key={f.href} href={f.href} className="transition hover:text-text">
              {f.label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
