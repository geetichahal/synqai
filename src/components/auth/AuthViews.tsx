"use client";
/** Sign-up and log-in pages for the password lock on this device. */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { Logo, SyncMark } from "@/components/Logo";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import { buttonPrimary, inputClass } from "@/components/ui";
import { STORE_KEYS } from "@/lib/client/store";
import { eraseEverything, logIn, reloadTo, safeNext, signUp, skipPassword, useVault } from "@/lib/client/vault";
import { passwordProblem, passwordStrength } from "@/lib/client/vault-crypto";

const noop = () => () => {};
/** Whether this browser has SynqAI data from before signing up (it gets encrypted too). */
const hasPlainData = () => STORE_KEYS.some((k) => k !== "synqai:settings" && localStorage.getItem(k) !== null);
const nextPath = () => safeNext(new URLSearchParams(window.location.search).get("next"));

function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-5xl items-center px-4 py-4">
        <Link href="/" aria-label="SynqAI home">
          <Logo />
        </Link>
        <div className="flex-1" />
        <ThemeSwitcher />
      </header>
      <main className="mx-auto grid w-full max-w-5xl flex-1 items-center gap-10 px-4 pb-16 pt-4 md:grid-cols-[minmax(0,26rem)_1fr] md:gap-16">
        {children}
        <Protects />
      </main>
    </div>
  );
}

function Card({ title, intro, children }: { title: string; intro?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="animate-rise rounded-theme border-theme bg-surface p-6 shadow-theme sm:p-8">
      <h1 className="font-display text-3xl font-bold tracking-tight">{title}</h1>
      {intro && <p className="mt-2 text-sm text-muted">{intro}</p>}
      <div className="mt-6">{children}</div>
    </section>
  );
}

const PROTECTS = [
  ["Encrypted on this device", "Your keys, chats, memory and usage are locked with AES-256. Without your password they're unreadable."],
  ["Nothing leaves your browser", "No email, no server, no database. Your password is never saved or sent anywhere."],
  ["Locks itself", "After 30 minutes without use, or whenever you press the lock button."],
] as const;

function Protects() {
  return (
    <aside className="hidden md:block">
      <div className="relative mb-8 flex size-20 items-center justify-center rounded-theme border-theme bg-surface shadow-glow">
        <svg viewBox="0 0 24 24" className="size-9 text-accent" aria-hidden="true">
          <path d="M7 10V7a5 5 0 0110 0v3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <rect x="4.5" y="10" width="15" height="10.5" rx="2.5" fill="none" stroke="currentColor" strokeWidth="2" />
          <circle cx="12" cy="15.2" r="1.6" fill="currentColor" />
        </svg>
      </div>
      <h2 className="font-display text-2xl font-bold tracking-tight">Your account lives on this device</h2>
      <ul className="mt-6 space-y-5">
        {PROTECTS.map(([t, d]) => (
          <li key={t} className="flex gap-3">
            <span className="mt-1.5 size-2 shrink-0 rounded-full bg-accent" aria-hidden="true" />
            <span>
              <span className="font-semibold">{t}</span>
              <span className="block text-sm text-muted">{d}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-8 text-sm text-muted">
        It doesn&apos;t sync: on another device, you sign up there.{" "}
        <Link href="/privacy#account" className="underline underline-offset-4 hover:text-text">
          How it works
        </Link>
      </p>
    </aside>
  );
}

function PasswordField({
  label,
  value,
  onChange,
  autoComplete,
  autoFocus,
  describedBy,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: "new-password" | "current-password";
  autoFocus?: boolean;
  describedBy?: string;
}) {
  const id = useId();
  const [show, setShow] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <div className="relative mt-1">
        <input
          id={id}
          type={show ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          aria-describedby={describedBy}
          className={`${inputClass} pr-16`}
          required
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full px-2 py-1 text-xs font-medium text-muted hover:text-text"
          aria-pressed={show}
          aria-label={show ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
        >
          {show ? "Hide" : "Show"}
        </button>
      </div>
    </div>
  );
}

function RememberBox({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-start gap-2.5 text-sm">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-4 accent-[var(--accent)]" />
      <span>
        Keep me logged in on this device for 7 days
        <span className="block text-xs text-muted">Otherwise SynqAI locks after 30 minutes without use. Don&apos;t tick this on a shared computer.</span>
      </span>
    </label>
  );
}

const STRENGTH = [
  { label: "Too weak", tone: "bg-danger", text: "text-danger" },
  { label: "Okay", tone: "bg-warn", text: "text-warn" },
  { label: "Good", tone: "bg-ok", text: "text-ok" },
  { label: "Strong", tone: "bg-ok", text: "text-ok" },
] as const;

function StrengthMeter({ password, id }: { password: string; id: string }) {
  const s = passwordStrength(password);
  const filled = password ? Math.max(1, s) : 0; // weak: one red bar; strong: all three
  return (
    <div id={id} className="mt-2" aria-live="polite">
      <div className="flex gap-1" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <span key={i} className={`h-1.5 flex-1 rounded-full ${i < filled ? STRENGTH[s].tone : "bg-surface-2"}`} />
        ))}
      </div>
      <p className="mt-1 text-xs text-muted">
        {password ? (
          <>
            Strength: <span className={`font-semibold ${STRENGTH[s].text}`}>{STRENGTH[s].label}</span>
            {s < 2 && " · a longer phrase is easier to remember and harder to guess"}
          </>
        ) : (
          "At least 8 characters. A short sentence works well."
        )}
      </p>
    </div>
  );
}

function Notice({ children, tone = "muted" }: { children: React.ReactNode; tone?: "muted" | "danger" }) {
  return (
    <p className={`rounded-[calc(var(--radius)-6px)] border-theme bg-surface-2 px-3 py-2 text-sm ${tone === "danger" ? "text-danger" : "text-muted"}`}>{children}</p>
  );
}

function Working({ children }: { children: React.ReactNode }) {
  return (
    <span className="flex items-center justify-center gap-2">
      <SyncMark className="size-4" spinning />
      {children}
    </span>
  );
}

// ---------- Sign up ----------

export function SignupView() {
  const { status } = useVault();
  const router = useRouter();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const hasData = useSyncExternalStore(noop, hasPlainData, () => false);
  const strengthId = useId();

  if (status === "loading") {
    return (
      <AuthShell>
        <Card title="Sign up">
          <p className="text-muted">Checking…</p>
        </Card>
      </AuthShell>
    );
  }

  if (status === "locked" || (status === "open" && !busy)) {
    return (
      <AuthShell>
        <Card title="You already have an account" intro="This device already has a SynqAI password.">
          <Link href={status === "open" ? "/chat" : "/login"} className={`${buttonPrimary} block text-center`}>
            {status === "open" ? "Go to chat →" : "Log in →"}
          </Link>
        </Card>
      </AuthShell>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = passwordProblem(password, confirm);
    if (problem) return setError(problem);
    setError(null);
    setBusy(true);
    try {
      await signUp(password, name, remember);
      router.replace(nextPath());
    } catch (err) {
      setBusy(false);
      setError(err instanceof Error ? err.message : "Couldn't create the account. Try again.");
    }
  };

  return (
    <AuthShell>
      <Card
        title={status === "skipped" ? "Add a password" : "Sign up"}
        intro="Create a password for SynqAI on this device. No email needed: everything stays in your browser, encrypted."
      >
        <form onSubmit={submit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="signup-name" className="text-sm font-medium">
              Your first name <span className="font-normal text-muted">(optional)</span>
            </label>
            <input
              id="signup-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="given-name"
              maxLength={40}
              className={`${inputClass} mt-1`}
              placeholder="For “Welcome back”"
            />
          </div>
          <div>
            <PasswordField label="Password" value={password} onChange={setPassword} autoComplete="new-password" describedBy={strengthId} />
            <StrengthMeter password={password} id={strengthId} />
          </div>
          <PasswordField label="Confirm password" value={confirm} onChange={setConfirm} autoComplete="new-password" />
          <RememberBox checked={remember} onChange={setRemember} />
          {hasData && <Notice>You&apos;ve used SynqAI here before. Your keys, chats and memory will be encrypted too.</Notice>}
          <Notice>
            <strong className="text-text">There&apos;s no reset email.</strong> If you forget this password, the only way back in is to erase
            SynqAI&apos;s data on this device and start again.
          </Notice>
          {error && (
            <p role="alert" className="text-sm font-medium text-danger">
              {error}
            </p>
          )}
          <button type="submit" className={`${buttonPrimary} w-full py-2.5`} disabled={busy}>
            {busy ? <Working>Encrypting…</Working> : status === "skipped" ? "Add password" : "Create account"}
          </button>
        </form>
        <div className="mt-6 space-y-2 text-center text-sm text-muted">
          <p>
            Already signed up on this device?{" "}
            <Link href="/login" className="font-medium text-accent underline-offset-4 hover:underline">
              Log in
            </Link>
          </p>
          <p>
            <button
              type="button"
              className="underline underline-offset-4 hover:text-text"
              onClick={() => {
                skipPassword();
                router.replace(nextPath());
              }}
            >
              {status === "skipped" ? "Not now, back to the app" : "Use without a password"}
            </button>
          </p>
        </div>
      </Card>
    </AuthShell>
  );
}

// ---------- Log in ----------

export function LoginView() {
  const { status, name } = useVault();
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState<"closed" | "open" | "sure">("closed");

  useEffect(() => {
    if (status === "open") router.replace(nextPath());
  }, [status, router]);

  if (status === "loading" || status === "open") {
    return (
      <AuthShell>
        <Card title="Log in">
          <p className="flex items-center gap-2 text-muted" role="status">
            <SyncMark className="size-5" spinning /> {status === "open" ? "Logged in. Opening…" : "Checking…"}
          </p>
        </Card>
      </AuthShell>
    );
  }

  if (status === "none" || status === "skipped") {
    return (
      <AuthShell>
        <Card
          title={status === "none" ? "No account here yet" : "No password set"}
          intro={
            status === "none"
              ? "Accounts live on each device, and this one doesn't have one yet."
              : "You're using SynqAI on this device without a password."
          }
        >
          <div className="space-y-3">
            <Link href="/signup" className={`${buttonPrimary} block text-center`}>
              {status === "none" ? "Sign up" : "Add a password"}
            </Link>
            {status === "skipped" && (
              <Link href="/chat" className="block text-center text-sm text-muted underline underline-offset-4 hover:text-text">
                Open the chat
              </Link>
            )}
          </div>
        </Card>
      </AuthShell>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) return setError("Enter your password.");
    setError(null);
    setBusy(true);
    try {
      const ok = await logIn(password, remember);
      if (!ok) {
        setBusy(false);
        setError("That password isn't right. Check Caps Lock and try again.");
      }
    } catch (err) {
      setBusy(false);
      setError(err instanceof Error ? err.message : "Couldn't log in. Try again.");
    }
  };

  return (
    <AuthShell>
      <Card title={name ? `Welcome back, ${name}` : "Welcome back"} intro="Enter your password to unlock your chats and keys on this device.">
        <form onSubmit={submit} className="space-y-4" noValidate>
          <PasswordField label="Password" value={password} onChange={setPassword} autoComplete="current-password" autoFocus />
          <RememberBox checked={remember} onChange={setRemember} />
          {error && (
            <p role="alert" className="text-sm font-medium text-danger">
              {error}
            </p>
          )}
          <button type="submit" className={`${buttonPrimary} w-full py-2.5`} disabled={busy}>
            {busy ? <Working>Unlocking…</Working> : "Log in"}
          </button>
        </form>

        <div className="mt-6 text-center text-sm text-muted">
          {forgot === "closed" ? (
            <button type="button" className="underline underline-offset-4 hover:text-text" onClick={() => setForgot("open")}>
              Forgot your password?
            </button>
          ) : (
            <div className="space-y-3 text-left">
              <Notice>
                Your data is encrypted with your password, and it isn&apos;t stored anywhere, so nobody can reset it, including us. You can erase
                SynqAI&apos;s data on this device (keys, chats, memory, usage) and start again.
              </Notice>
              {forgot === "open" ? (
                <div className="flex gap-2">
                  <button type="button" className="flex-1 rounded-[calc(var(--radius)-4px)] border-theme bg-surface-2 px-3 py-2 font-medium text-danger" onClick={() => setForgot("sure")}>
                    Erase and start again
                  </button>
                  <button type="button" className="rounded-[calc(var(--radius)-4px)] px-3 py-2 hover:text-text" onClick={() => setForgot("closed")}>
                    Cancel
                  </button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="flex-1 rounded-[calc(var(--radius)-4px)] border-theme bg-danger px-3 py-2 font-semibold text-white"
                    onClick={async () => {
                      await eraseEverything();
                      reloadTo("/signup");
                    }}
                  >
                    Yes, erase everything on this device
                  </button>
                  <button type="button" className="rounded-[calc(var(--radius)-4px)] px-3 py-2 hover:text-text" onClick={() => setForgot("closed")}>
                    Cancel
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </Card>
    </AuthShell>
  );
}
