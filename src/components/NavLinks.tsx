"use client";
/** Icon links to the dashboard and settings, shared by every page header. */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { lock, reloadTo, useVault } from "@/lib/client/vault";

const LINKS = [
  {
    href: "/dashboard",
    label: "Quota dashboard",
    icon: <path d="M4 16V9M8 16V5M12 16v-5M16 16V7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />,
  },
  {
    href: "/leaderboard",
    label: "Model leaderboard",
    icon: (
      <path
        d="M6.5 3.5h7v4a3.5 3.5 0 01-7 0v-4zM6.5 5H4v1a2.5 2.5 0 002.6 2.5M13.5 5H16v1a2.5 2.5 0 01-2.6 2.5M10 11v3M7 16.5h6M8 14h4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    ),
  },
  {
    href: "/memory",
    label: "Memory",
    icon: (
      <path
        d="M6 3.5h8a1 1 0 011 1V17l-5-3-5 3V4.5a1 1 0 011-1z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    ),
  },
  {
    href: "/settings",
    label: "Settings",
    icon: (
      <path
        d="M10 12.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM16.2 11.6l1.3 1-1.5 2.6-1.6-.5a6 6 0 01-1.6.9L12.5 18h-3l-.3-1.4a6 6 0 01-1.6-.9l-1.6.5-1.5-2.6 1.3-1a6 6 0 010-1.8l-1.3-1L6 7.2l1.6.5a6 6 0 011.6-.9L9.5 5h3l.3 1.4a6 6 0 011.6.9l1.6-.5 1.5 2.6-1.3 1a6 6 0 010 1.8z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    ),
  },
];

export function NavLinks() {
  const path = usePathname();
  const { status } = useVault();
  return (
    <nav className="flex items-center">
      {LINKS.map((l) => {
        const active = path === l.href;
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-label={l.label}
            title={l.label}
            aria-current={active ? "page" : undefined}
            className={`rounded-full p-2 transition hover:bg-surface-2 hover:text-text ${active ? "bg-surface-2 text-text" : "text-muted"}`}
          >
            <svg viewBox="0 0 20 20" className="size-5" aria-hidden="true">
              {l.icon}
            </svg>
          </Link>
        );
      })}
      {status === "open" && (
        <button
          type="button"
          aria-label="Lock SynqAI"
          title="Lock SynqAI"
          onClick={async () => {
            await lock();
            reloadTo(`/login?next=${encodeURIComponent(path)}`);
          }}
          className="rounded-full p-2 text-muted transition hover:bg-surface-2 hover:text-text"
        >
          <svg viewBox="0 0 20 20" className="size-5" aria-hidden="true">
            <path d="M6.5 9V6.5a3.5 3.5 0 017 0V9" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            <rect x="4.5" y="9" width="11" height="8" rx="2" fill="none" stroke="currentColor" strokeWidth="1.8" />
          </svg>
        </button>
      )}
    </nav>
  );
}
