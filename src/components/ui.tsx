/**
 * Shared building blocks. Every page uses these, so sizes, radii, shadows and
 * states stay the same everywhere. Colours come from the theme tokens in
 * globals.css (never raw values), icons from Lucide.
 */
import type { LucideIcon } from "lucide-react";

/** The content column of a page. */
export function PageShell({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  return <div className={`mx-auto w-full px-4 py-8 sm:px-8 sm:py-12 ${wide ? "max-w-6xl" : "max-w-3xl"}`}>{children}</div>;
}

/** Page title, a line under it, and optional actions on the right. */
export function PageHeader({ title, description, actions, icon: Icon }: { title: string; description?: React.ReactNode; actions?: React.ReactNode; icon?: LucideIcon }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="flex items-center gap-2.5 text-[26px] font-semibold leading-tight tracking-tight">
          {Icon && (
            <span className="grid size-9 place-items-center rounded-theme-sm bg-accent-soft text-accent" aria-hidden="true">
              <Icon className="size-[18px]" strokeWidth={2} />
            </span>
          )}
          {title}
        </h1>
        {description && <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

/** A section heading inside a page. */
export function SectionTitle({ title, description, className = "" }: { title: string; description?: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      {description && <p className="mt-1 text-sm leading-relaxed text-muted">{description}</p>}
    </div>
  );
}

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-theme-lg border-theme bg-surface shadow-theme-sm ${className}`}>{children}</div>;
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-10 shrink-0 rounded-full transition focus-visible:shadow-glow ${checked ? "bg-accent" : "bg-line-strong"}`}
    >
      <span
        className={`absolute top-1/2 size-[18px] -translate-y-1/2 rounded-full bg-white shadow-sm transition-all duration-200 ease-theme ${
          checked ? "left-[calc(100%-1.3rem)]" : "left-[3px]"
        }`}
      />
    </button>
  );
}

export type Tone = "ok" | "warn" | "danger" | "muted" | "accent";

export function Badge({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  const tones = {
    ok: "text-ok bg-ok/10",
    warn: "text-warn bg-warn/10",
    danger: "text-danger bg-danger/10",
    muted: "text-muted border-theme",
    accent: "text-accent bg-accent-soft",
  } as const;
  return <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${tones[tone]}`}>{children}</span>;
}

/** A status: coloured dot plus words (never colour alone). */
export function StatusDot({ tone, label, pulse }: { tone: Tone; label: React.ReactNode; pulse?: boolean }) {
  const dot = { ok: "bg-ok", warn: "bg-warn", danger: "bg-danger", muted: "bg-line-strong", accent: "bg-accent" }[tone];
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-muted">
      <span className="relative flex size-2">
        {pulse && <span className={`absolute inset-0 animate-ping rounded-full opacity-60 ${dot}`} />}
        <span className={`relative size-2 rounded-full ${dot}`} />
      </span>
      {label}
    </span>
  );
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
    <div role={tone === "danger" ? "alert" : "status"} className={`rounded-theme border px-3.5 py-2.5 text-sm leading-relaxed ${tones[tone]}`}>
      {children}
    </div>
  );
}

/** An empty state: icon, a line, and what to do next. */
export function EmptyNote({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-theme-lg border border-dashed border-line-strong px-6 py-10 text-center">
      <span className="grid size-10 place-items-center rounded-full bg-surface-2 text-muted" aria-hidden="true">
        <Icon className="size-5" />
      </span>
      <p className="mt-3 text-sm font-medium">{title}</p>
      {children && <div className="mt-1 max-w-sm text-sm text-muted">{children}</div>}
    </div>
  );
}

// Buttons: one shape (8px corners), three heights (sm 32, md 40, lg 48), four looks.
const button =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition duration-150 disabled:pointer-events-none disabled:opacity-50";
export const buttonPrimary = `${button} h-10 bg-accent px-4 text-on-accent shadow-theme-sm hover:bg-accent-hover`;
export const buttonSecondary = `${button} h-10 border-theme bg-surface px-4 text-text shadow-theme-sm hover:border-line-strong hover:bg-surface-2`;
export const buttonGhost = `${button} h-9 px-3 text-muted hover:bg-surface-2 hover:text-text`;
export const buttonDanger = `${button} h-10 bg-danger px-4 text-white hover:opacity-90`;
export const buttonLarge = "!h-12 !px-6 !text-[15px]";
/** A square icon-only button; give it an aria-label. */
export const iconButton =
  "inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-muted transition duration-150 hover:bg-surface-2 hover:text-text disabled:pointer-events-none disabled:opacity-40";
export const inputClass =
  "h-10 w-full rounded-lg border-theme bg-surface px-3 text-sm outline-none transition placeholder:text-muted/80 hover:border-line-strong focus:border-accent focus:shadow-glow";
