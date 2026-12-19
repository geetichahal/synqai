/**
 * The SynqAI mark: three models as nodes on one loop, joined by the arcs
 * that carry the conversation between them. The top node is the one
 * answering now. Same geometry as the animated SyncNodes.
 */
export function SyncMark({ className = "size-7" }: { className?: string; spinning?: boolean }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="var(--brand)" />
      {/* Arcs between the nodes, with a gap at each node so the loop reads as hand-offs */}
      <g transform="translate(0 1)">
        <g fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" opacity="0.92">
          <path d="M19.73 8.36A8.5 8.5 0 0 1 24.48 16.59" />
          <path d="M20.75 23.05A8.5 8.5 0 0 1 11.25 23.05" />
          <path d="M7.52 16.59A8.5 8.5 0 0 1 12.27 8.36" />
        </g>
        <circle cx="16" cy="7.5" r="2.8" fill="#99f6e4" />
        <circle cx="23.36" cy="20.25" r="2.8" fill="#fff" />
        <circle cx="8.64" cy="20.25" r="2.8" fill="#fff" />
      </g>
    </svg>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <SyncMark className="size-7 shrink-0" />
      <span className={`font-display text-[18px] font-semibold tracking-tight ${compact ? "hidden sm:inline" : ""}`}>
        Synq<span className="text-accent">AI</span>
      </span>
    </span>
  );
}
