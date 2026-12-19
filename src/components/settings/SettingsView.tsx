"use client";
import { ChevronUp, Settings, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { KeyCard } from "@/components/setup/KeyCard";
import { Badge, buttonDanger, buttonGhost, buttonSecondary, inputClass, PageHeader, PageShell, Toggle } from "@/components/ui";
import { useCatalog, useUnavailable } from "@/lib/client/actions";
import { formatUsd, modelLabel } from "@/lib/client/labels";
import {
  runsStore,
  checksStore,
  keysStore,
  limitsStore,
  quotaStore,
  settingsStore,
  spendStore,
  useStore,
} from "@/lib/client/store";
import { useNow } from "@/lib/client/use-now";
import { authClient, deleteAccount, eraseData, reload, signOut, useAccount } from "@/lib/client/account";
import { deleteAllChats } from "@/lib/client/chats";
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
      <PageHeader icon={Settings} title="Settings" description="Your account, keys, models, limits and data." />
      <nav aria-label="Settings sections" className="-mt-4 flex flex-wrap gap-1.5">
        {SECTIONS.map(([id, label]) => (
          <a key={id} href={`#${id}`} className="rounded-md border-theme bg-surface px-2.5 py-1 text-[13px] text-muted transition hover:bg-surface-2 hover:text-text">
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
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      <p className="mt-1 text-sm text-muted">{intro}</p>
      <div className="mt-5">{children}</div>
    </section>
  );
}

function KeysSection() {
  return (
    <Section id="keys" title="API keys" intro="Saved to your account, encrypted. Test a key to check it works and which models it can use.">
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
            <ol className="divide-y-[length:var(--border-width)] divide-line overflow-hidden rounded-theme-lg border-theme bg-surface shadow-theme-sm">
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
      <ChevronUp className={`size-3.5 ${up ? "" : "rotate-180"}`} aria-hidden="true" />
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
    <div className="rounded-theme-lg border-theme bg-surface shadow-theme-sm">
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
      <div className="space-y-4 rounded-theme-lg border-theme bg-surface p-5 shadow-theme-sm">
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
            <p className={`mt-2 flex items-center gap-1.5 text-xs font-medium ${b.level === "reached" ? "text-danger" : "text-warn"}`}>
              <TriangleAlert className="size-3.5 shrink-0" aria-hidden="true" />
              {b.level === "reached"
                ? "Cap reached: paid replies are paused until next month. Free models still work."
                : `${Math.round(share * 100)}% of your cap used. You'll be warned in the chat.`}
            </p>
          )}
        </div>
      </div>
    </Section>
  );
}

function AccountSection() {
  const { user } = useAccount();
  const router = useRouter();
  const [name, setName] = useState(user?.name ?? "");
  const [nameMsg, setNameMsg] = useState<string | null>(null);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<"name" | "password" | "logout" | null>(null);

  if (!user) return null;

  const saveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy("name");
    const { error } = await authClient.updateUser({ name: name.trim() });
    setBusy(null);
    setNameMsg(error ? "Couldn't save your name." : "Saved.");
    if (!error) void reload();
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next.length < 8) return setPwMsg({ ok: false, text: "Use at least 8 characters for the new password." });
    setBusy("password");
    setPwMsg(null);
    const { error } = await authClient.changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: true });
    setBusy(null);
    if (error) {
      return setPwMsg({ ok: false, text: error.status === 400 || error.status === 401 ? "Your current password isn't right." : (error.message ?? "Couldn't change the password.") });
    }
    setCurrent("");
    setNext("");
    setPwMsg({ ok: true, text: "Password changed. Other devices were logged out." });
  };

  return (
    <Section id="account" title="Account" intro="Your SynqAI account. Your data is saved to it, encrypted at rest, and only you can open it.">
      <div className="divide-y divide-line rounded-theme-lg border-theme bg-surface">
        <form onSubmit={saveName} className="grid gap-3 p-5 sm:grid-cols-[180px_1fr]">
          <label htmlFor="profile-name" className="text-sm font-medium sm:pt-2.5">
            Name
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <input id="profile-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={`${inputClass} max-w-xs`} />
            <button type="submit" className={buttonSecondary} disabled={busy === "name" || !name.trim() || name.trim() === user.name}>
              Save
            </button>
            {nameMsg && <span role="status" className="text-sm text-muted">{nameMsg}</span>}
          </div>
        </form>
        <div className="grid gap-1 p-5 sm:grid-cols-[180px_1fr]">
          <p className="text-sm font-medium">Email</p>
          <p className="text-sm">
            {user.email} <Badge tone="ok">Confirmed</Badge>
          </p>
        </div>
        <form onSubmit={changePassword} className="grid gap-3 p-5 sm:grid-cols-[180px_1fr]" noValidate>
          <p className="text-sm font-medium sm:pt-2.5">Password</p>
          <div className="grid max-w-xs gap-2">
            <input type="password" aria-label="Current password" placeholder="Current password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className={inputClass} />
 <input type="password" aria-label="New password" placeholder="New password (8+ characters)" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} className={inputClass} />
 <button type="submit" className={`${buttonSecondary} justify-self-start`} disabled={busy === "password" || !current || !next}>
              {busy === "password" ? "Changing…" : "Change password"}
            </button>
            {pwMsg && (
              <p role={pwMsg.ok ? "status" : "alert"} className={`text-sm ${pwMsg.ok ? "text-ok" : "text-danger"}`}>
                {pwMsg.text}
              </p>
            )}
          </div>
        </form>
        <div className="flex flex-wrap items-center justify-between gap-3 p-5">
          <p className="text-sm text-muted">Log out of SynqAI on this device.</p>
          <button
            type="button"
            className={buttonSecondary}
 disabled={busy === "logout"}
            onClick={async () => {
              setBusy("logout");
              await signOut();
              router.replace("/login");
            }}
          >
            Log out
          </button>
        </div>
      </div>
      <DeleteAccount />
    </Section>
  );
}

function DeleteAccount() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="mt-6 rounded-theme border border-danger/30 p-5">
      <h3 className="text-sm font-semibold">Delete account</h3>
      <p className="mt-1 text-sm text-muted">Permanently deletes your account and everything in it: keys, chats, memory and usage. This can&apos;t be undone.</p>
      {open ? (
        <form
          className="mt-4 flex max-w-md flex-wrap items-center gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const problem = await deleteAccount(password);
            setBusy(false);
            if (problem) return setError(problem);
            router.replace("/login?deleted=1");
          }}
        >
          <input type="password" aria-label="Your password" placeholder="Your password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={`${inputClass} max-w-[220px]`} autoFocus />
          <button type="submit" className={buttonDanger} disabled={busy || !password}>
 {busy ? "Deleting…" : "Delete forever"}
          </button>
          <button type="button" className={buttonGhost} onClick={() => setOpen(false)}>
 Cancel
          </button>
          {error && (
            <p role="alert" className="w-full text-sm text-danger">
              {error}
            </p>
          )}
        </form>
      ) : (
        <button type="button" className={`${buttonSecondary} mt-4 text-danger`} onClick={() => setOpen(true)}>
          Delete account…
        </button>
      )}
    </div>
  );
}

/** A JSON file of everything in the account (keys included), for the user's own records. */
/** Downloads everything in the account, every saved conversation included. */
async function exportData(): Promise<boolean> {
  const res = await fetch("/api/data?all=1", { cache: "no-store" });
  if (!res.ok) return false;
  const { data } = (await res.json()) as { data?: Record<string, string> };
  const readable = Object.fromEntries(
    Object.entries(data ?? {}).map(([k, v]) => {
      try {
        return [k, JSON.parse(v)];
      } catch {
        return [k, v];
      }
    }),
  );
  const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), data: readable }, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `synqai-data-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  return true;
}

function DataSection() {
  const [done, setDone] = useState<string | null>(null);
  const act = (label: string, fn: () => void) => {
    if (!window.confirm(`${label}?`)) return;
    fn();
    setDone(`${label}: done.`);
  };
  return (
    <Section id="data" title="Your data" intro="Everything below is saved to your account, encrypted at rest. Download a copy or erase it at any time.">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={buttonSecondary} onClick={() =>
 act("Delete all saved chats", deleteAllChats)
          }>
          Delete all chats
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
        <button type="button" className={buttonSecondary} onClick={exportData}>
 Download my data
        </button>
        <button
          type="button"
          className={`${buttonSecondary} text-danger`}
          onClick={async () => {
            if (!window.confirm("Erase all your data (keys, chats, memory, usage)? Your account stays. This can't be undone.")) return;
            setDone((await eraseData()) ? "All your data was erased." : "Couldn't erase your data. Try again.");
          }}
        >
          Erase all data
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
