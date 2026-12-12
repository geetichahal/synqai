"use client";
import { useState } from "react";
import { Badge, buttonPrimary, buttonSecondary, inputClass } from "@/components/ui";
import { saveKey, testKey, useCatalog, useUnavailable } from "@/lib/client/actions";
import { providerName } from "@/lib/client/labels";
import { checksStore, keysStore, useStore } from "@/lib/client/store";
import { guideFor, looksLikeOtherProvider } from "@/lib/providers/guide";
import type { ProviderConfig } from "@/lib/providers/types";

export function KeyCard({ provider, defaultOpen = false }: { provider: ProviderConfig; defaultOpen?: boolean }) {
  const keys = useStore(keysStore);
  const checks = useStore(checksStore);
  const catalog = useCatalog();
  const unavailable = useUnavailable(catalog);
  const guide = guideFor(provider.id);
  const saved = keys[provider.id] ?? "";
  const check = checks[provider.id];

  const [open, setOpen] = useState(defaultOpen);
  const [draft, setDraft] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  const [testing, setTesting] = useState(false);
  const value = draft ?? saved;
  const mixUp = value ? looksLikeOtherProvider(provider.id, value.trim()) : null;
  const missing = provider.models.filter((m) => unavailable.has(`${provider.id}/${m.id}`));

  const saveAndTest = async () => {
    saveKey(provider.id, value);
    setDraft(null);
    if (!value.trim()) return;
    setTesting(true);
    try {
      await testKey(provider.id);
    } finally {
      setTesting(false);
    }
  };

  let status: React.ReactNode = <Badge tone="muted">Not added</Badge>;
  if (testing) status = <Badge tone="accent">Checking…</Badge>;
  else if (saved && !check) status = <Badge tone="muted">Saved, not tested</Badge>;
  else if (check?.ok) status = <Badge tone="ok">● Working</Badge>;
  else if (check) status = <Badge tone="danger">● {check.kind === "auth" ? "Rejected" : "Couldn't check"}</Badge>;

  return (
    <section className="rounded-theme border-theme bg-surface shadow-theme">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-5 py-4 text-left"
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-base font-bold">{provider.name}</h3>
            {provider.lane === "paid" && <Badge tone="warn">Paid</Badge>}
            {guide?.recommended && <Badge tone="accent">Recommended</Badge>}
          </div>
          {guide && <p className="mt-0.5 text-sm text-muted">{guide.pitch}</p>}
        </div>
        {status}
        <svg viewBox="0 0 20 20" className={`size-4 shrink-0 text-muted transition ${open ? "rotate-180" : ""}`} aria-hidden="true">
          <path d="M5 8l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>

      {open && (
        <div className="space-y-4 border-t-[length:var(--border-width)] border-line px-5 py-4">
          {guide && (
            <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-start">
              <div>
                <p className="text-xs text-muted">
                  {guide.time} · {guide.needs}
                </p>
                <ol className="mt-2 space-y-1.5 text-sm">
                  {guide.steps.map((step, i) => (
                    <li key={i} className="flex gap-2.5">
                      <span className="grid size-5 shrink-0 place-items-center rounded-full bg-surface-2 text-[11px] font-bold text-accent">
                        {i + 1}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </div>
              <a href={provider.keyUrl} target="_blank" rel="noreferrer" className={`${buttonSecondary} whitespace-nowrap text-center`}>
                Open {provider.name.split(" ")[0]} ↗
              </a>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void saveAndTest();
            }}
          >
            <label htmlFor={`key-${provider.id}`} className="text-sm font-medium">
              API key
            </label>
            <div className="mt-1 flex gap-2">
              <div className="relative flex-1">
                <input
                  id={`key-${provider.id}`}
                  type={show ? "text" : "password"}
                  autoComplete="off"
                  spellCheck={false}
                  value={value}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={guide?.prefixes ? `${guide.prefixes[0]}…` : "Paste your key"}
                  className={`${inputClass} pr-14 font-mono`}
                />
                <button
                  type="button"
                  onClick={() => setShow((s) => !s)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-xs font-medium text-muted hover:text-text"
                >
                  {show ? "Hide" : "Show"}
                </button>
              </div>
              <button type="submit" disabled={testing || (!value.trim() && !saved)} className={buttonPrimary}>
                {value.trim() ? "Save & test" : "Remove"}
              </button>
            </div>

            {mixUp && (
              <p className="mt-2 text-sm text-warn">This looks like a {providerName(mixUp)} key. Is it in the right box?</p>
            )}
          </form>

          {check && !testing && (
            <div role="status" className="text-sm">
              {check.ok ? (
                <p className="text-ok">
                  Key works
                  {check.models ? ` · ${check.models.length} models available to it` : ""}.{check.note ? ` ${check.note}` : ""}
                </p>
              ) : (
                <p className="text-danger">{check.message}</p>
              )}
              {missing.length > 0 && (
                <p className="mt-1 text-muted">
                  Not available for this key, so SynqAI will skip: {missing.map((m) => m.label).join(", ")}.
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
