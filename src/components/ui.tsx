/** Shared building blocks for the app's pages (inside the app shell). */

/** The content column of a page. */
export function PageShell({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  return <div className={`mx-auto w-full px-4 py-8 sm:px-8 sm:py-10 ${wide ? "max-w-6xl" : "max-w-3xl"}`}>{children}</div>;
}

/** Page title, a line under it, and optional actions on the right. */
export function PageHeader({ title, description, actions }: { title: string; description?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-theme border-theme bg-surface shadow-theme ${className}`}>{children}</div>;
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-10 shrink-0 rounded-full transition focus-visible:shadow-glow focus-visible:outline-none ${checked ? "bg-accent" : "bg-line"}`}
    >
      <span
        className={`absolute top-1/2 size-[18px] -translate-y-1/2 rounded-full bg-white shadow-sm transition-all duration-200 ease-theme ${
          checked ? "left-[calc(100%-1.3rem)]" : "left-[3px]"
        }`}
      />
    </button>
  );
}

export function Badge({ tone, children }: { tone: "ok" | "warn" | "danger" | "muted" | "accent"; children: React.ReactNode }) {
  const tones = {
    ok: "text-ok bg-ok/10",
    warn: "text-warn bg-warn/10",
    danger: "text-danger bg-danger/10",
    muted: "text-muted bg-surface-2",
    accent: "text-accent bg-accent-soft",
  } as const;
  return <span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-medium ${tones[tone]}`}>{children}</span>;
}

/** A small spinner for buttons and loading rows. */
export function Spinner({ className = "size-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={`${className} animate-sync`} aria-hidden="true" fill="none">
      <circle cx="10" cy="10" r="7.5" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2" />
      <path d="M17.5 10A7.5 7.5 0 0010 2.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** A status message: info, success, warning or error. */
export function Notice({ tone = "info", children }: { tone?: "info" | "ok" | "warn" | "danger"; children: React.ReactNode }) {
  const tones = {
    info: "border-line bg-surface-2 text-text",
    ok: "border-ok/30 bg-ok/10 text-text",
    warn: "border-warn/30 bg-warn/10 text-text",
    danger: "border-danger/30 bg-danger/10 text-text",
  } as const;
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={`rounded-lg border px-3.5 py-2.5 text-sm leading-relaxed ${tones[tone]}`}>
      {children}
    </div>
  );
}

const button = "inline-flex items-center justify-center gap-2 rounded-lg text-sm font-medium transition focus-visible:shadow-glow focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50";
export const buttonPrimary = `${button} h-10 bg-accent px-4 text-on-accent hover:opacity-90`;
export const buttonSecondary = `${button} h-10 border-theme bg-surface px-4 text-text hover:bg-surface-2`;
export const buttonGhost = `${button} h-9 px-3 text-muted hover:bg-surface-2 hover:text-text`;
export const buttonDanger = `${button} h-10 bg-danger px-4 text-white hover:opacity-90`;
export const inputClass =
  "h-10 w-full rounded-lg border-theme bg-surface px-3 text-sm outline-none transition placeholder:text-muted/70 focus:border-accent focus:shadow-glow";
