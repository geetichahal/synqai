"use client";
import Link from "next/link";
import { useState } from "react";
import { KeyCard } from "@/components/setup/KeyCard";
import { Badge, buttonSecondary, inputClass, PageShell, Toggle } from "@/components/ui";
import { useCatalog, useUnavailable } from "@/lib/client/actions";
import { formatUsd, modelLabel } from "@/lib/client/labels";
import {
  memoryStore,
  runsStore,
  chatStore,
  checksStore,
  keysStore,
  limitsStore,
  quotaStore,
  settingsStore,
  spendStore,
  useStore,
} from "@/lib/client/store";
import { useNow } from "@/lib/client/use-now";
import { changePassword, eraseEverything, lock, newRecoveryCode, reloadTo, useVault } from "@/lib/client/vault";
import { RecoveryCodeBox } from "@/components/auth/AuthViews";
import { passwordProblem } from "@/lib/client/vault-crypto";
import { CATALOG } from "@/lib/providers/catalog";
import { limitKey } from "@/lib/providers/overrides";
import type { ProviderConfig, QuotaLimits } from "@/lib/providers/types";
import { budget, DEFAULT_WARN_AT, WARN_LEVELS } from "@/lib/router/budget";
import { SpendTracker } from "@/lib/router/cost";
import { completeOrder, moveModel } from "@/lib/router/order";

const SECTIONS = [
  ["account", "Account"],
  ["keys", "API keys"],
  ["models", "Models"],
  ["limits", "Free limits"],
  ["paid", "Paid lane"],
  ["data", "Your data"],
] as const;

export function SettingsView() {
  return (
    <PageShell>
      <h1 className="animate-rise font-display text-3xl font-bold tracking-tight">Settings</h1>
      <nav aria-label="Settings sections" className="mt-4 flex flex-wrap gap-2">
        {SECTIONS.map(([id, label]) => (
          <a key={id} href={`#${id}`} className="rounded-full border-theme bg-surface px-3 py-1 text-sm transition hover:shadow-glow">
            {label}
          </a>
        ))}
      </nav>
      <div className="mt-10 space-y-14">
        <AccountSection />
        <KeysSection />
        <ModelsSection />
        <LimitsSection />
        <PaidSection />
        <DataSection />
      </div>
    </PageShell>
  );
}

function Section({ id, title, intro, children }: { id: string; title: string; intro: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24">
      <h2 className="font-display text-xl font-bold">{title}</h2>
      <p className="mt-1 text-sm text-muted">{intro}</p>
      <div className="mt-5">{children}</div>
    </section>
  );
}

function KeysSection() {
  return (
    <Section id="keys" title="API keys" intro="Saved only in this browser. Test a key to check it works and which models it can use.">
      <div className="space-y-3">
        {CATALOG.map((p) => (
          <KeyCard key={p.id} provider={p} />
        ))}
      </div>
    </Section>
  );
}

function ModelsSection() {
  const settings = useStore(settingsStore);
  const keys = useStore(keysStore);
  const checks = useStore(checksStore);
  const catalog = useCatalog();
  const unavailable = useUnavailable(catalog);
  const order = completeOrder(settings.order, catalog);
  const disabled = new Set(settings.disabled);

  const setOrder = (next: typeof order) => settingsStore.set((s) => ({ ...s, order: next }));
  const setEnabled = (id: string, on: boolean) =>
    settingsStore.set((s) => ({ ...s, disabled: on ? s.disabled.filter((d) => d !== id) : [...s.disabled, id] }));

  return (
    <Section
      id="models"
      title="Models"
      intro="In Auto mode, SynqAI tries models from the top down: free ones first, paid ones only as a last resort. Switch off any you don't want."
    >
      {(["free", "paid"] as const).map((lane) => {
        const rows = order.filter((r) => catalog.find((p) => p.id === r.provider)?.lane === lane);
        return (
          <div key={lane} className="mb-6">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">{lane === "free" ? "Free" : "Paid"}</p>
            <ol className="divide-y-[length:var(--border-width)] divide-line overflow-hidden rounded-theme border-theme bg-surface shadow-theme">
              {rows.map((r, i) => {
                const id = `${r.provider}/${r.model}`;
                const provider = catalog.find((p) => p.id === r.provider)!;
                const missingKey = !keys[r.provider];
                const notForKey = unavailable.has(id);
                const rejected = checks[r.provider]?.ok === false;
                return (
                  <li key={id} className="flex items-center gap-3 px-4 py-2.5">
                    <span className="w-5 text-right text-xs font-bold text-muted">{i + 1}</span>
                    <div className="flex flex-col">
                      <MoveButton label={`Move ${modelLabel(r.provider, r.model)} up`} up disabled={i === 0} onClick={() => setOrder(moveModel(order, r, -1, catalog))} />
                      <MoveButton
                        label={`Move ${modelLabel(r.provider, r.model)} down`}
                        disabled={i === rows.length - 1}
                        onClick={() => setOrder(moveModel(order, r, 1, catalog))}
                      />
                    </div>
                    <div className={`min-w-0 flex-1 ${disabled.has(id) ? "opacity-50" : ""}`}>
                      <p className="truncate text-sm font-medium">{modelLabel(r.provider, r.model)}</p>
                      <p className="truncate text-xs text-muted">{provider.name}</p>
                    </div>
                    {missingKey && <Badge tone="muted">No key</Badge>}
                    {!missingKey && rejected && <Badge tone="danger">Key rejected</Badge>}
                    {!missingKey && !rejected && notForKey && <Badge tone="warn">Not on your key</Badge>}
                    <Toggle checked={!disabled.has(id)} onChange={(on) => setEnabled(id, on)} label={`Use ${modelLabel(r.provider, r.model)}`} />
                  </li>
                );
              })}
            </ol>
          </div>
        );
      })}
      {settings.order && (
        <button type="button" className={buttonSecondary} onClick={() => settingsStore.set((s) => ({ ...s, order: undefined }))}>
          Reset order
        </button>
      )}
    </Section>
  );
}

function MoveButton({ label, up, disabled, onClick }: { label: string; up?: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} disabled={disabled} onClick={onClick} className="rounded p-0.5 text-muted transition hover:text-accent disabled:opacity-25">
      <svg viewBox="0 0 20 20" className={`size-3.5 ${up ? "" : "rotate-180"}`} aria-hidden="true">
        <path d="M5 12l5-5 5 5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

const LIMIT_FIELDS: [keyof QuotaLimits, string][] = [
  ["requestsPerMinute", "Requests / min"],
  ["requestsPerDay", "Requests / day"],
  ["tokensPerMinute", "Tokens / min"],
  ["tokensPerDay", "Tokens / day"],
];

function LimitsSection() {
  const catalog = useCatalog();
  const overrides = useStore(limitsStore);
  const free = catalog.filter((p) => p.lane === "free");

  // One editor per allowance: the provider (shared limits) or each model.
  const rows = free.flatMap((p) =>
    p.limitScope === "provider"
      ? [{ key: limitKey(p, ""), title: p.name, subtitle: "Shared by all its models", limits: p.limits ?? {}, provider: p }]
      : p.models.map((m) => ({ key: limitKey(p, m.id), title: m.label, subtitle: p.name, limits: m.limits ?? {}, provider: p })),
  );

  return (
    <Section
      id="limits"
      title="Free limits"
      intro="Starting estimates of each free allowance, used to predict when a model will run out. If a provider changes its free tier, update the numbers here. Leave a box empty for no limit."
    >
      <div className="space-y-3">
        {rows.map((row) => (
          <LimitsRow key={row.key} row={row} edited={Boolean(overrides[row.key])} />
        ))}
      </div>
    </Section>
  );
}

function LimitsRow({
  row,
  edited,
}: {
  row: { key: string; title: string; subtitle: string; limits: QuotaLimits; provider: ProviderConfig };
  edited: boolean;
}) {
  const [open, setOpen] = useState(false);
  const set = (field: keyof QuotaLimits, raw: string) =>
    limitsStore.set((o) => {
      const current = { ...row.limits, ...o[row.key] };
      const n = Number(raw);
      if (raw.trim() === "" || !Number.isFinite(n) || n <= 0) delete current[field];
      else current[field] = Math.round(n);
      return { ...o, [row.key]: current };
    });
  const reset = () =>
    limitsStore.set((o) => {
      const next = { ...o };
      delete next[row.key];
      return next;
    });

  const summary = LIMIT_FIELDS.filter(([f]) => row.limits[f]).map(([f, l]) => `${row.limits[f]!.toLocaleString()} ${l.toLowerCase()}`);

  return (
    <div className="rounded-theme border-theme bg-surface shadow-theme">
      <button type="button" onClick={() => setOpen((x) => !x)} aria-expanded={open} className="flex w-full items-center gap-3 px-4 py-3 text-left">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">
            {row.title} {edited && <Badge tone="accent">Edited</Badge>}
          </p>
          <p className="truncate text-xs text-muted">
            {row.subtitle} · {summary.length ? summary.join(" · ") : "no limits set"}
          </p>
        </div>
        <span className="text-xs text-accent">{open ? "Close" : "Edit"}</span>
      </button>
      {open && (
        <div className="border-t-[length:var(--border-width)] border-line px-4 py-3">
          {/* key: refresh the boxes after "Reset to default" */}
          <div key={JSON.stringify(row.limits)} className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {LIMIT_FIELDS.map(([field, label]) => (
              <label key={field} className="text-xs text-muted">
                {label}
                <input
                  type="number"
                  min={1}
                  defaultValue={row.limits[field] ?? ""}
                  onBlur={(e) => set(field, e.target.value)}
                  className={`${inputClass} mt-1 text-text`}
                />
              </label>
            ))}
          </div>
          {edited && (
            <button type="button" onClick={reset} className={`${buttonSecondary} mt-3`}>
              Reset to default
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function PaidSection() {
  const settings = useStore(settingsStore);
  const spendState = useStore(spendStore);
  const now = useNow();
  const spent = new SpendTracker({ state: spendState ?? undefined, now: () => now }).spentThisMonth();
  const paid = settings.paid;
  const setPaid = (change: Partial<typeof paid>) => settingsStore.set((s) => ({ ...s, paid: { ...s.paid, ...change } }));
  const warnAt = paid.warnAt ?? DEFAULT_WARN_AT;
  const b = budget(spent, paid.monthlyCapUsd, warnAt);
  const share = b.share;

  return (
    <Section
      id="paid"
      title="Paid lane"
      intro="Paid models are used only when every free model is out. SynqAI checks the most a reply could cost before sending, so it never goes over your cap."
    >
      <div className="space-y-4 rounded-theme border-theme bg-surface p-5 shadow-theme">
        <div className="flex items-center justify-between gap-4">
          <span className="text-sm font-medium">Use paid models as a last resort</span>
          <Toggle checked={paid.enabled} onChange={(v) => setPaid({ enabled: v })} label="Use paid models as a last resort" />
        </div>
        <label className="flex items-center justify-between gap-4 text-sm">
          <span>Monthly cap (USD)</span>
          <input
            type="number"
            min={0}
            step={0.5}
            value={paid.monthlyCapUsd}
            onChange={(e) => setPaid({ monthlyCapUsd: Math.max(0, Number(e.target.value) || 0) })}
            className={`${inputClass} w-28 text-right`}
          />
        </label>
        <label className="flex items-center justify-between gap-4 text-sm">
          <span>Warn me at</span>
          <select value={warnAt} onChange={(e) => setPaid({ warnAt: Number(e.target.value) })} className={`${inputClass} w-auto`}>
            {WARN_LEVELS.map((w) => (
              <option key={w} value={w}>
                {Math.round(w * 100)}% of the cap
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center justify-between gap-4 text-sm">
          <span>Before each paid reply</span>
          <select value={paid.approval} onChange={(e) => setPaid({ approval: e.target.value as "ask" | "auto" })} className={`${inputClass} w-auto`}>
            <option value="ask">Ask me</option>
            <option value="auto">Don&apos;t ask (stay under cap)</option>
          </select>
        </label>
        <div>
          <div className="flex justify-between text-sm">
            <span className="text-muted">Spent this month</span>
            <span>
              <strong>{formatUsd(spent)}</strong> of {formatUsd(paid.monthlyCapUsd)}
            </span>
          </div>
          <div className="relative mt-2 h-2 overflow-hidden rounded-full bg-surface-2">
            <div
              className={`h-full rounded-full ${b.level === "reached" ? "bg-danger" : b.level === "warn" ? "bg-warn" : "bg-accent"}`}
              style={{ width: `${share * 100}%` }}
            />
            {/* Where the warning starts */}
            <span className="absolute inset-y-0 w-0.5 bg-muted/60" style={{ left: `${warnAt * 100}%` }} aria-hidden="true" />
          </div>
          {b.level !== "ok" && (
            <p className={`mt-2 text-xs font-medium ${b.level === "reached" ? "text-danger" : "text-warn"}`}>
              {b.level === "reached"
                ? "▲ Cap reached: paid replies are paused until next month. Free models still work."
                : `▲ ${Math.round(share * 100)}% of your cap used. You'll be warned in the chat.`}
            </p>
          )}
        </div>
      </div>
    </Section>
  );
}

function AccountSection() {
  const { status, name, stay, hasRecovery } = useVault();
  const [shownCode, setShownCode] = useState<string | null>(null);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  if (status !== "open") {
    return (
      <Section id="account" title="Account" intro="Your account is a password lock on this device. Nothing is sent to a server.">
        <p className="text-sm text-muted">
          No password yet: anyone who uses this browser can open your chats and keys.
        </p>
        <Link href="/signup?next=/settings" className={`${buttonSecondary} mt-3 inline-block`}>
          Add a password →
        </Link>
      </Section>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = passwordProblem(next, confirm);
    if (problem) return setMsg({ ok: false, text: problem });
    setBusy(true);
    setMsg(null);
    try {
      const result = await changePassword(current, next);
      setMsg(result.ok ? { ok: true, text: "Password changed. Use the new one from now on." } : { ok: false, text: "Your current password isn't right." });
      if (result.recoveryCode) setShownCode(result.recoveryCode);
      if (result.ok) {
        setCurrent("");
        setNext("");
        setConfirm("");
      }
    } catch {
      setMsg({ ok: false, text: "Couldn't change the password. Nothing was changed." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section id="account" title="Account" intro="A password lock on this device. Your data is encrypted with it; nothing is sent to a server.">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm">
          Logged in{name ? ` as ${name}` : ""}.{" "}
          <span className="text-muted">
            {stay === "remember" ? "Kept logged in for up to 7 days." : "Locks after 30 minutes without use."}
          </span>
        </p>
        <button
          type="button"
          className={buttonSecondary}
          onClick={async () => {
            await lock();
            reloadTo("/login?next=/settings");
          }}
        >
          Lock now
        </button>
      </div>

      <form onSubmit={submit} className="mt-6 grid max-w-md gap-3" noValidate>
        <h3 className="font-semibold">Change password</h3>
        <label className="text-sm">
          Current password
          <input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className={`${inputClass} mt-1`} />
        </label>
        <label className="text-sm">
          New password <span className="text-muted">(at least 8 characters)</span>
          <input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} className={`${inputClass} mt-1`} />
        </label>
        <label className="text-sm">
          Confirm new password
          <input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={`${inputClass} mt-1`} />
        </label>
        <button type="submit" className={`${buttonSecondary} justify-self-start`} disabled={busy || !current || !next}>
          {busy ? "Changing…" : "Change password"}
        </button>
        {msg && (
          <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-ok" : "text-danger"}`}>
            {msg.text}
          </p>
        )}
      </form>

      <RecoverySettings hasRecovery={!!hasRecovery} shownCode={shownCode} setShownCode={setShownCode} />

      <div className="mt-8">
        <h3 className="font-semibold">Delete account</h3>
        <p className="mt-1 text-sm text-muted">Erases the password and every bit of SynqAI data on this device: keys, chats, memory and usage.</p>
        <button
          type="button"
          className={`${buttonSecondary} mt-3 text-danger`}
          onClick={async () => {
            if (!window.confirm("Delete your account and erase all SynqAI data on this device? This can't be undone.")) return;
            await eraseEverything();
            reloadTo("/");
          }}
        >
          Delete account and data
        </button>
      </div>
    </Section>
  );
}

function RecoverySettings({
  hasRecovery,
  shownCode,
  setShownCode,
}: {
  hasRecovery: boolean;
  shownCode: string | null;
  setShownCode: (c: string | null) => void;
}) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (shownCode) {
    return (
      <div className="mt-8 max-w-md">
        <h3 className="font-semibold">Your new recovery code</h3>
        <p className="mb-3 mt-1 text-sm text-muted">The old code no longer works. Save this one before you leave this page.</p>
        <RecoveryCodeBox code={shownCode} doneLabel="Done" onDone={() => setShownCode(null)} />
      </div>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const code = await newRecoveryCode(password);
      if (code) {
        setPassword("");
        setShownCode(code);
      } else setError("Your password isn't right.");
    } catch {
      setError("Couldn't make a new code. Nothing was changed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="mt-8 grid max-w-md gap-3" noValidate>
      <h3 className="font-semibold">Recovery code</h3>
      <p className="text-sm text-muted">
        {hasRecovery
          ? "Lets you set a new password if you forget yours. Lost it, or think someone saw it? Make a new one: the old one stops working."
          : "You don't have one yet. It lets you set a new password if you forget yours."}
      </p>
      <label className="text-sm">
        Your password
        <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={`${inputClass} mt-1`} />
      </label>
      <button type="submit" className={`${buttonSecondary} justify-self-start`} disabled={busy || !password}>
        {busy ? "Making a code…" : hasRecovery ? "Make a new recovery code" : "Make a recovery code"}
      </button>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </form>
  );
}

function DataSection() {
  const [done, setDone] = useState<string | null>(null);
  const act = (label: string, fn: () => void) => {
    if (!window.confirm(`${label}?`)) return;
    fn();
    setDone(`${label}: done.`);
  };
  return (
    <Section id="data" title="Your data" intro="Everything below is stored only in this browser (encrypted, if you have a password). Nothing is kept on our server.">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={buttonSecondary} onClick={() =>
            act("Clear the chat", () => {
              chatStore.set([]);
              memoryStore.set((m) => ({ ...m, summary: null }));
            })
          }>
          Clear chat
        </button>
        <button type="button" className={buttonSecondary} onClick={() => act("Reset usage counters", () => quotaStore.set(null))}>
          Reset usage counters
        </button>
        <button type="button" className={buttonSecondary} onClick={() => act("Clear the leaderboard", () => runsStore.set([]))}>
          Clear leaderboard
        </button>
        <button
          type="button"
          className={`${buttonSecondary} text-danger`}
          onClick={() =>
            act("Remove all keys", () => {
              keysStore.set({});
              checksStore.set({});
            })
          }
        >
          Remove all keys
        </button>
      </div>
      {done && (
        <p role="status" className="mt-3 text-sm text-ok">
          {done}
        </p>
      )}
    </Section>
  );
}
