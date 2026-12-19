/** Two arcs chasing each other: models handing a conversation over. */
export function SyncMark({ className = "size-7", spinning = false }: { className?: string; spinning?: boolean }) {
  return (
    <svg viewBox="0 0 32 32" className={`${className} ${spinning ? "animate-sync" : ""}`} aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="var(--accent)" />
      <path d="M8.5 16a7.5 7.5 0 0 1 13-5.1" fill="none" stroke="var(--on-accent)" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M23.5 16a7.5 7.5 0 0 1-13 5.1" fill="none" stroke="var(--on-accent)" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M22.2 7.2v4.4h-4.4" fill="none" stroke="var(--on-accent)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M9.8 24.8v-4.4h4.4" fill="none" stroke="var(--on-accent)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <SyncMark className="size-7" />
      <span className={`text-[17px] font-semibold tracking-tight ${compact ? "hidden sm:inline" : ""}`}>SynqAI</span>
    </span>
  );
}
