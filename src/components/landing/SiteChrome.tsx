/** Header and footer for the public pages (landing, privacy). */
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";

const NAV = [
  { href: "/#how", label: "How it works" },
  { href: "/#providers", label: "Models" },
  { href: "/privacy", label: "Privacy" },
  { href: "/#faq", label: "FAQ" },
];

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-20 border-b-[length:var(--border-width)] border-line bg-bg/80 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-3 sm:gap-4">
        <Link href="/" aria-label="SynqAI home">
          <Logo />
        </Link>
        <nav className="ml-4 hidden items-center gap-5 text-sm text-muted md:flex">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="transition hover:text-text">
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="flex-1" />
        <ThemeSwitcher />
        <Link href="/login" className="shrink-0 rounded-full px-2 py-1.5 text-sm font-medium text-muted transition hover:text-text">
          Log in
        </Link>
        <Link
          href="/signup"
          className="shrink-0 rounded-full border-theme bg-accent px-3.5 py-1.5 text-sm font-semibold text-on-accent shadow-glow transition hover:brightness-110"
        >
          Sign up
        </Link>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t-[length:var(--border-width)] border-line">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-muted sm:flex-row sm:items-center">
        <div className="flex items-center gap-2">
          <Logo />
        </div>
        <p className="sm:ml-4">Your keys and chats are private to your account.</p>
        <nav className="flex gap-5 sm:ml-auto">
          <Link href="/signup" className="hover:text-text">
            Sign up
          </Link>
          <Link href="/setup" className="hover:text-text">
            Add keys
          </Link>
          <Link href="/chat" className="hover:text-text">
            Chat
          </Link>
          <Link href="/dashboard" className="hover:text-text">
            Quota
          </Link>
          <Link href="/privacy" className="hover:text-text">
            Privacy
          </Link>
        </nav>
      </div>
    </footer>
  );
}
