import { useId } from "react";

/** Two arcs chasing each other: models handing a conversation over. */
export function SyncMark({ className = "size-7", spinning = false }: { className?: string; spinning?: boolean }) {
  const id = useId();
  return (
    <svg viewBox="0 0 32 32" className={`${className} ${spinning ? "animate-sync" : ""}`} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--accent)" />
          <stop offset="1" stopColor="var(--accent-2)" />
        </linearGradient>
      </defs>
      <path d="M6 16a10 10 0 0 1 17.3-6.8" fill="none" stroke={`url(#${id})`} strokeWidth="3.2" strokeLinecap="round" />
      <path d="M26 16a10 10 0 0 1-17.3 6.8" fill="none" stroke={`url(#${id})`} strokeWidth="3.2" strokeLinecap="round" />
      <path d="M24.5 4.5v5.2h-5.2" fill="none" stroke="var(--accent-2)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M7.5 27.5v-5.2h5.2" fill="none" stroke="var(--accent)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="flex items-center gap-2">
      <SyncMark />
      <span className="hidden font-display text-xl font-bold tracking-tight sm:inline">
        Synq<span className="text-accent">AI</span>
      </span>
    </span>
  );
}
