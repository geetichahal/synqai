"use client";
/**
 * Sign-up, log-in, email confirmation, and password reset pages.
 * The server (Better Auth, /api/auth/*) does the work; these are the forms.
 */
import { ChevronRight, CloudCheck, KeyRound, Lock, Mail } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo } from "@/components/Logo";
import { SyncNodes } from "@/components/SyncNodes";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import { buttonPrimary, buttonSecondary, inputClass, Notice, Spinner } from "@/components/ui";
import { authClient, lastEmail, reload, safeNext, signOut, useAccount } from "@/lib/client/account";

const MIN_PASSWORD = 8;

// ---------- Frame ----------

function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_440px] xl:grid-cols-[1fr_520px]">
      <div className="flex flex-col px-5 py-5 sm:px-8">
        <div className="flex items-center justify-between">
          <Link href="/" aria-label="SynqAI home">
            <Logo />
          </Link>
          <ThemeSwitcher />
        </div>
        <main className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[380px]">{children}</div>
        </main>
        <p className="text-center text-xs text-muted">
          <Link href="/privacy" className="hover:text-text">
            Privacy
          </Link>
          <span className="mx-2">·</span>
          <Link href="/terms" className="hover:text-text">
            Terms
          </Link>
          <span className="mx-2">·</span>
          <Link href="/" className="hover:text-text">
            About SynqAI
          </Link>
        </p>
      </div>
      <aside className="hidden border-l-[length:var(--border-width)] border-line bg-surface lg:flex lg:flex-col lg:justify-center lg:px-12">
        <div className="mb-6 grid size-14 place-items-center rounded-theme-lg border-theme bg-bg" aria-hidden="true">
          <SyncNodes state="idle" className="size-9" />
        </div>
        <p className="text-sm font-medium text-accent">One chat, every free model</p>
        <p className="mt-3 font-display text-2xl font-semibold leading-snug tracking-tight">When one AI runs out of free quota, the next one picks up the conversation.</p>
        <ul className="mt-8 space-y-4 text-sm text-muted">
          {(
            [
              [KeyRound, "Your own free keys", "Gemini, Groq, Cerebras, OpenRouter and more. Nothing to pay."],
              [CloudCheck, "Synced to your account", "Chats, keys and settings follow you to any device, encrypted at rest."],
              [Lock, "Private by default", "Only you can open your workspace. Delete it any time."],
            ] as const
          ).map(([Icon, t, d]) => (
            <li key={t} className="flex gap-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent" aria-hidden="true">
                <Icon className="size-4" />
              </span>
              <span>
                <span className="font-medium text-text">{t}.</span> {d}
              </span>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}

function Heading({ title, sub }: { title: string; sub?: React.ReactNode }) {
  return (
    <div className="mb-7">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {sub && <p className="mt-2 text-sm leading-relaxed text-muted">{sub}</p>}
    </div>
  );
}

function Field({ label, id, hint, aside, ...input }: { label: string; id: string; hint?: string; aside?: React.ReactNode } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        {aside}
      </div>
      <input id={id} name={id} className={inputClass} aria-describedby={hint ? `${id}-hint` : undefined} {...input} />
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-xs text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

function PasswordField(props: { label: string; id: string; value: string; onChange: (v: string) => void; autoComplete: string; hint?: string; aside?: React.ReactNode }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Field
        label={props.label}
        id={props.id}
        hint={props.hint}
        aside={props.aside}
        type={show ? "text" : "password"}
        required
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        autoComplete={props.autoComplete}
        style={{ paddingRight: "3.5rem" }}
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? "Hide password" : "Show password"}
        className="absolute right-1.5 top-[31px] h-7 rounded-md px-2 text-xs font-medium text-muted hover:bg-surface-2 hover:text-text"
      >
        {show ? "Hide" : "Show"}
      </button>
    </div>
  );
}

function Submit({ busy, children }: { busy: boolean; children: React.ReactNode }) {
  return (
    <button type="submit" disabled={busy} className={`${buttonPrimary} w-full`}>
      {busy && <Spinner />}
      {children}
    </button>
  );
}

/** Turns a Better Auth error into a sentence for the user. */
function message(error: { status?: number; message?: string } | null | undefined, fallback: string): string {
  if (!error) return fallback;
  if (error.status === 429) return "Too many attempts. Wait a minute, then try again.";
  if (!error.status) return "Couldn't reach SynqAI. Check your connection and try again.";
  return error.message || fallback;
}

/**
 * Already signed in on a log-in or sign-up page: instead of going straight in,
 * show who is signed in, with "Continue as …" and a way to switch accounts.
 * Returns the page to show, or null to show the form. `skip` while the form
 * itself is signing in, so the chooser doesn't flash before the app opens.
 */
function useSignedInChooser(next: string, other: string, opts: { skip?: boolean; onSignedOut?: () => void } = {}): React.ReactNode {
  const { status, user } = useAccount();
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  if (opts.skip) return null;
  if (status === "loading" && !leaving) {
    return (
      <AuthShell>
        <div className="flex justify-center py-10" role="status" aria-label="Checking your account">
          <Spinner />
        </div>
      </AuthShell>
    );
  }
  if (status !== "ready" || !user) return null;
  const switchAccount = async () => {
    setLeaving(true);
    await signOut();
    opts.onSignedOut?.();
    setLeaving(false);
  };
  return (
    <AuthShell>
      <Heading title="Welcome back" sub="You're already logged in on this device." />
      <button
        type="button"
        onClick={() => router.replace(next)}
        className="flex w-full items-center gap-3 rounded-xl border-theme bg-surface p-3.5 text-left shadow-theme transition hover:border-accent/40"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent-soft font-semibold text-accent" aria-hidden="true">
          {(user.name.trim()[0] ?? user.email[0] ?? "?").toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">Continue as {user.name}</span>
          <span className="block truncate text-xs text-muted">{user.email}</span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden="true" />
      </button>
      <button type="button" disabled={leaving} onClick={switchAccount} className={`${buttonSecondary} mt-3 w-full`}>
        {leaving && <Spinner />}
        {other}
      </button>
      <p className="mt-3 text-center text-xs text-muted">This logs {user.name} out on this device first.</p>
    </AuthShell>
  );
}

function useNext() {
  return safeNext(useSearchParams().get("next"));
}

// ---------- Check your inbox (after sign-up, or log-in before confirming) ----------

function CheckInbox({ email, next, intro }: { email: string; next: string; intro: string }) {
  const [state, setState] = useState<"idle" | "busy" | "sent" | "error">("idle");
  const [error, setError] = useState("");
  const resend = async () => {
    setState("busy");
    const { error } = await authClient.sendVerificationEmail({ email, callbackURL: `/verify-email?next=${encodeURIComponent(next)}` });
    if (error) {
      setError(message(error, "Couldn't send the email."));
      setState("error");
    } else setState("sent");
  };
  return (
    <div>
      <div className="mb-6 flex size-11 items-center justify-center rounded-xl bg-accent-soft text-accent" aria-hidden="true">
        <Mail className="size-5" />
      </div>
      <Heading
        title="Check your inbox"
        sub={
          <>
            {intro} <span className="font-medium text-text">{email}</span>. Open it and press <span className="font-medium text-text">Confirm email</span> to continue.
          </>
        }
      />
      <div className="space-y-3">
        {state === "sent" && <Notice tone="ok">Sent again. It can take a minute, and may land in spam.</Notice>}
        {state === "error" && <Notice tone="danger">{error}</Notice>}
        <button type="button" className={`${buttonSecondary} w-full`} disabled={state === "busy"} onClick={resend}>
          {state === "busy" && <Spinner />}
          Resend the email
        </button>
        <p className="pt-2 text-center text-sm text-muted">
          Wrong address?{" "}
          <Link href="/signup" className="font-medium text-accent hover:underline">
            Sign up again
          </Link>
        </p>
      </div>
    </div>
  );
}

// ---------- Sign up ----------

export function SignupView() {
  const next = useNext();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const chooser = useSignedInChooser(next, "Create another account");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!name.trim()) return setError("Enter your name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError("Enter a valid email address.");
    if (password.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters for your password.`);
    setBusy(true);
    const { error } = await authClient.signUp.email({
      name: name.trim(),
      email: email.trim(),
      password,
      callbackURL: `/verify-email?next=${encodeURIComponent(next)}`,
    });
    setBusy(false);
    if (error) return setError(message(error, "Couldn't create the account."));
    setSentTo(email.trim());
  };

  if (chooser) return chooser;
  return (
    <AuthShell>
      {sentTo ? (
        <CheckInbox email={sentTo} next={next} intro="We sent a confirmation link to" />
      ) : (
        <>
          <Heading title="Create your account" sub="Free. Bring your own free AI keys; we never charge you." />
          <form onSubmit={submit} className="space-y-4" noValidate>
            <Field label="Name" id="name" autoComplete="name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Asha" maxLength={80} />
            <Field label="Email" id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
            <PasswordField label="Password" id="password" value={password} onChange={setPassword} autoComplete="new-password" hint={`At least ${MIN_PASSWORD} characters. A short phrase is easiest to remember.`} />
            {error && <Notice tone="danger">{error}</Notice>}
            <Submit busy={busy}>Create account</Submit>
            <p className="text-center text-xs leading-relaxed text-muted">
              By creating an account you agree to the{" "}
              <Link href="/terms" className="underline underline-offset-2 hover:text-text">
                terms of use
              </Link>{" "}
              and{" "}
              <Link href="/privacy" className="underline underline-offset-2 hover:text-text">
                privacy page
              </Link>
              .
            </p>
          </form>
          <p className="mt-6 text-center text-sm text-muted">
            Already have an account?{" "}
            <Link href={`/login?next=${encodeURIComponent(next)}`} className="font-medium text-accent hover:underline">
              Log in
            </Link>
          </p>
        </>
      )}
    </AuthShell>
  );
}

// ---------- Log in ----------

export function LoginView() {
  const next = useNext();
  const router = useRouter();
  const params = useSearchParams();
  // The last account used on this device, filled in to save typing. The form only
  // shows once the account check has run in the browser, so this never differs from the server's HTML.
  const [email, setEmail] = useState(lastEmail);
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [unverified, setUnverified] = useState<string | null>(null);
  const chooser = useSignedInChooser(next, "Use another account", { skip: busy, onSignedOut: () => setEmail("") });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    const { error } = await authClient.signIn.email({ email: email.trim(), password, rememberMe: remember });
    if (error) {
      setBusy(false);
      if (error.status === 403) return setUnverified(email.trim());
      if (error.status === 401) return setError("That email and password don't match an account.");
      return setError(message(error, "Couldn't log in."));
    }
    await reload();
    router.replace(next);
  };

  if (chooser) return chooser;
  if (unverified) {
    return (
      <AuthShell>
        <CheckInbox email={unverified} next={next} intro="Confirm your email first. We just sent a new link to" />
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <Heading title="Welcome back" sub="Log in to your SynqAI workspace." />
      {params.get("reset") === "1" && (
        <div className="mb-4">
          <Notice tone="ok">Password changed. Log in with your new password.</Notice>
        </div>
      )}
      {params.get("deleted") === "1" && (
        <div className="mb-4">
          <Notice tone="ok">Your account and all its data were deleted.</Notice>
        </div>
      )}
      <form onSubmit={submit} className="space-y-4">
        <Field label="Email" id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        <PasswordField
          label="Password"
          id="password"
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
          aside={
            <Link href="/forgot-password" className="text-xs font-medium text-accent hover:underline">
              Forgot password?
            </Link>
          }
        />
        <label className="flex items-center gap-2.5 text-sm">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="size-4 accent-[var(--accent)]" />
          Keep me logged in on this device
        </label>
        {error && <Notice tone="danger">{error}</Notice>}
        <Submit busy={busy}>Log in</Submit>
      </form>
      <p className="mt-6 text-center text-sm text-muted">
        New to SynqAI?{" "}
        <Link href={`/signup?next=${encodeURIComponent(next)}`} className="font-medium text-accent hover:underline">
          Create an account
        </Link>
      </p>
    </AuthShell>
  );
}

// ---------- After the confirmation link ----------

export function VerifyEmailView() {
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const failed = params.get("error");
  const router = useRouter();
  const { status } = useAccount();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (!failed && status === "ready") {
      const t = setTimeout(() => router.replace(next), 900);
      return () => clearTimeout(t);
    }
  }, [failed, status, next, router]);

  if (failed) {
    return (
      <AuthShell>
        <Heading title="This link has expired" sub="Confirmation links work once, for 24 hours. Enter your email and we'll send a fresh one." />
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            await authClient.sendVerificationEmail({ email: email.trim(), callbackURL: `/verify-email?next=${encodeURIComponent(next)}` });
            setSent(true);
          }}
        >
          <Field label="Email" id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          {sent && <Notice tone="ok">If that address has an unconfirmed account, a new link is on its way.</Notice>}
          <Submit busy={false}>Send a new link</Submit>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <Heading
        title={status === "loading" ? "Confirming…" : "Email confirmed"}
        sub={status === "signed-out" ? "Your email is confirmed. Log in to continue." : "Opening your workspace…"}
      />
      {status === "signed-out" ? (
        <Link href={`/login?next=${encodeURIComponent(next)}`} className={`${buttonPrimary} w-full`}>
          Log in
        </Link>
      ) : (
        <Spinner className="size-5 text-accent" />
      )}
    </AuthShell>
  );
}

// ---------- Forgot / reset password ----------

export function ForgotPasswordView() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  return (
    <AuthShell>
      <Heading title="Reset your password" sub="Enter your account's email and we'll send you a link to choose a new password." />
      {done ? (
        <div className="space-y-4">
          <Notice tone="ok">
            If there&apos;s an account for <span className="font-medium">{email}</span>, a reset link is on its way. It works once and expires in 1 hour.
          </Notice>
          <Link href="/login" className={`${buttonSecondary} w-full`}>
            Back to log in
          </Link>
        </div>
      ) : (
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            const { error } = await authClient.requestPasswordReset({ email: email.trim(), redirectTo: `${window.location.origin}/reset-password` });
            setBusy(false);
            if (error) setError(message(error, "Couldn't send the email."));
            else setDone(true);
          }}
        >
          <Field label="Email" id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
          {error && <Notice tone="danger">{error}</Notice>}
          <Submit busy={busy}>Send reset link</Submit>
          <p className="text-center text-sm text-muted">
            <Link href="/login" className="font-medium text-accent hover:underline">
              Back to log in
            </Link>
          </p>
        </form>
      )}
    </AuthShell>
  );
}

export function ResetPasswordView() {
  const params = useSearchParams();
  const token = params.get("token");
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!token || params.get("error")) {
    return (
      <AuthShell>
        <Heading title="This link has expired" sub="Reset links work once, for 1 hour. Ask for a new one." />
        <Link href="/forgot-password" className={`${buttonPrimary} w-full`}>
          Send a new link
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <Heading title="Choose a new password" sub="You'll be logged out on every device, then you can log in with the new password." />
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setError("");
          if (password.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters.`);
          if (password !== confirm) return setError("The two passwords don't match.");
          setBusy(true);
          const { error } = await authClient.resetPassword({ newPassword: password, token });
          setBusy(false);
          if (error) return setError(error.status === 400 ? "This link has expired or was already used. Ask for a new one." : message(error, "Couldn't change the password."));
          router.replace("/login?reset=1");
        }}
      >
        <PasswordField label="New password" id="new-password" value={password} onChange={setPassword} autoComplete="new-password" hint={`At least ${MIN_PASSWORD} characters.`} />
        <PasswordField label="Confirm new password" id="confirm-password" value={confirm} onChange={setConfirm} autoComplete="new-password" />
        {error && <Notice tone="danger">{error}</Notice>}
        <Submit busy={busy}>Set new password</Submit>
      </form>
    </AuthShell>
  );
}
