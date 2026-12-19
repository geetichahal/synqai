"use client";
/**
 * Quota dashboard: how much free AI is left, what each allowance looks like,
 * and what happened recently. Everything is read from this browser's storage.
 */
import { ArrowLeftRight, ArrowRight, ChartColumn, CircleCheck, CircleX, Coins, Gauge, Hourglass, KeyRound, Pause, RefreshCw, TriangleAlert, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { Badge, EmptyNote, PageHeader, PageShell, buttonSecondary } from "@/components/ui";
import { useCatalog, useUnavailable } from "@/lib/client/actions";
import { formatUsd, formatWait, modelLabel, providerName } from "@/lib/client/labels";
import { activityStore, keysStore, quotaStore, settingsStore, spendStore, useStore } from "@/lib/client/store";
import { useNow } from "@/lib/client/use-now";
import { buildBuckets, hourlyUsage, summarize, switchesSince, type BucketView, type Meter } from "@/lib/quota/dashboard";
import { DAY, QuotaTracker, emptyState } from "@/lib/quota/tracker";
import { budget, DEFAULT_WARN_AT } from "@/lib/router/budget";
import { SpendTracker } from "@/lib/router/cost";
import { formatTime, seriesColor, UsageChart } from "./UsageChart";

const compact = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });
const whole = new Intl.NumberFormat();

export function DashboardView() {
  const now = useNow();
  const catalog = useCatalog();
  const unavailable = useUnavailable(catalog);
  const keys = useStore(keysStore);
  const quota = useStore(quotaStore);
  const settings = useStore(settingsStore);
  const spendState = useStore(spendStore);
  const activity = useStore(activityStore);

  const state = useMemo(() => quota ?? emptyState(), [quota]);
  const skip = useMemo(() => new Set([...settings.disabled, ...unavailable]), [settings.disabled, unavailable]);
  const buckets = useMemo(() => buildBuckets(catalog, keys, state, now, skip), [catalog, keys, state, now, skip]);
  const slots = useMemo(() => hourlyUsage(state, now), [state, now]);
  const summary = summarize(buckets);
  const spent = new SpendTracker({ state: spendState ?? undefined, now: () => now }).spentThisMonth();
  const spendLevel = spent > 0 || settings.paid.enabled ? budget(spent, settings.paid.monthlyCapUsd, settings.paid.warnAt ?? DEFAULT_WARN_AT).level : "ok";
  const missing = catalog.filter((p) => p.lane === "free" && !keys[p.id]);

  const tryNow = (b: BucketView) => {
    const tracker = new QuotaTracker({ state, catalog });
    tracker.clearCooldown(b.provider, b.models[0]);
    quotaStore.set(tracker.getState());
  };

  return (
    <PageShell wide>
      <PageHeader
        icon={ChartColumn}
        title="Usage"
        description="How much free AI you have left. Counted from your own chats, so a provider's numbers can differ a little."
      />

      {now === 0 ? (
        <p className="mt-10 text-sm text-muted">Loading…</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile
              icon={CircleCheck}
              label="Models ready now"
              value={`${summary.modelsReady} of ${summary.modelsTotal}`}
              note="Free models that can answer this second"
              share={summary.modelsTotal ? summary.modelsReady / summary.modelsTotal : undefined}
            />
            <Tile
              icon={Gauge}
              label="Free requests left today"
              value={`${summary.requestsLeftIsLowerBound ? "≥ " : ""}${compact.format(summary.requestsLeftToday)}`}
              note={summary.requestsLeftIsLowerBound ? "Some providers set no daily limit" : "Added up across your keys"}
            />
            <Tile icon={ArrowLeftRight} label="Switches, last 24 h" value={whole.format(switchesSince(activity, now - DAY))} note="Times a model ran out and the next took over" />
            <Tile
              icon={Coins}
              label="Paid spend this month"
              value={formatUsd(spent)}
              note={settings.paid.enabled ? `Cap ${formatUsd(settings.paid.monthlyCapUsd)}` : "Paid lane is off"}
              badge={
                spendLevel === "reached" ? (
                  <Badge tone="danger">
                    <CircleX className="size-3" aria-hidden="true" />
                    Cap reached
                  </Badge>
                ) : spendLevel === "warn" ? (
                  <Badge tone="warn">
                    <TriangleAlert className="size-3" aria-hidden="true" />
                    {Math.round((spent / settings.paid.monthlyCapUsd) * 100)}% of cap
                  </Badge>
                ) : null
              }
            />
          </div>

          <Card className="mt-6">
            <h2 className="text-lg font-semibold">Requests answered, last 24 hours</h2>
            <p className="text-xs text-muted">Per hour, by provider</p>
            <div className="mt-4">
              <UsageChart slots={slots} providers={catalog.map((p) => p.id)} />
            </div>
          </Card>

          <h2 className="mt-12 text-xl font-semibold">Free allowances</h2>
          <p className="mt-1 text-sm text-muted">
            One card per limit. Some providers share one limit across all their models.{" "}
            <Link href="/settings#limits" className="underline underline-offset-4 hover:text-text">
              Edit limits
            </Link>
          </p>
          {buckets.length === 0 ? (
            <div className="mt-4">
              <EmptyNote icon={KeyRound} title="No free keys yet">
                <Link href="/setup" className="inline-flex items-center gap-1 font-medium text-accent hover:underline">
                  Add one in a minute
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </EmptyNote>
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
              {buckets.map((b) => (
                <BucketCard key={b.key} bucket={b} now={now} onTryNow={() => tryNow(b)} />
              ))}
            </div>
          )}
          {missing.length > 0 && (
            <p className="mt-4 text-sm text-muted">
              More free quota:{" "}
              {missing.map((p, i) => (
                <span key={p.id}>
                  {i > 0 && ", "}
                  <Link href="/setup" className="font-medium text-text underline underline-offset-4 hover:text-accent">
                    {p.name}
                  </Link>
                </span>
              ))}
            </p>
          )}

          <h2 className="mt-12 text-xl font-semibold">Recent activity</h2>
          <Card className="mt-4">
            {activity.length === 0 ? (
              <p className="text-sm text-muted">Nothing yet. Every answer and every switch is listed here.</p>
            ) : (
              <ul className="divide-y divide-grid">
                {activity
                  .slice(-10)
                  .reverse()
                  .map((e, i) => (
                    <li key={`${e.t}-${i}`} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-2 text-sm">
                      <span className="w-12 shrink-0 text-xs tabular-nums text-muted">{formatTime(e.t)}</span>
                      <span className="size-2 shrink-0 rounded-full" style={{ background: seriesColor(e.provider) }} aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate">{modelLabel(e.provider, e.model)}</span>
                      <span className="w-full pl-[4.25rem] text-xs text-muted sm:w-auto sm:pl-0 sm:text-right">
                        {e.outcome === "answered" ? (
                          <>
                            Answered{e.tokens ? ` · ${compact.format(e.tokens)} tokens` : ""}
                            {e.costUsd ? ` · ${formatUsd(e.costUsd)}` : ""}
                          </>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-warn">
                            <ArrowLeftRight className="size-3" aria-hidden="true" />
                            Switched: {e.reason}
                          </span>
                        )}
                      </span>
                    </li>
                  ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </PageShell>
  );
}

function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-theme-lg border-theme bg-surface p-4 shadow-theme-sm sm:p-5 ${className}`}>{children}</div>;
}

function Tile({ icon: Icon, label, value, note, badge, share }: { icon: LucideIcon; label: string; value: string; note: string; badge?: React.ReactNode; share?: number }) {
  return (
    <Card>
      <div className="flex items-start justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-medium text-muted">
          <Icon className="size-3.5 text-accent" aria-hidden="true" />
          {label}
        </p>
        {badge}
      </div>
      <p className="mt-2 font-display text-3xl font-semibold tracking-tight tabular-nums">{value}</p>
      {share !== undefined && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
          <div className="bar-ease h-full rounded-full bg-accent" style={{ width: `${share * 100}%` }} />
        </div>
      )}
      <p className="mt-1.5 text-[11px] leading-snug text-muted">{note}</p>
    </Card>
  );
}

function StateBadge({ bucket, now }: { bucket: BucketView; now: number }) {
  const s = bucket.status;
  const back = s.availableAt ? ` · back ${formatWait(s.availableAt - now)}` : "";
  switch (s.state) {
    case "ready":
      return <StatusBadge tone="ok" icon={CircleCheck} text="Ready" />;
    case "low":
      return <StatusBadge tone="warn" icon={TriangleAlert} text="Running low" />;
    case "predicted_out":
      return <StatusBadge tone="warn" icon={Hourglass} text={`Used up${back}`} />;
    case "cooling_down":
      return <StatusBadge tone="danger" icon={Pause} text={`Resting${back}`} />;
    case "key_invalid":
      return <StatusBadge tone="danger" icon={CircleX} text="Key rejected" />;
    case "too_large":
      return <StatusBadge tone="warn" icon={TriangleAlert} text="Too small" />;
  }
}

function StatusBadge({ tone, icon: Icon, text }: { tone: "ok" | "warn" | "danger"; icon: LucideIcon; text: string }) {
  return (
    <Badge tone={tone}>
      <Icon className="size-3" aria-hidden="true" />
      {text}
    </Badge>
  );
}

function BucketCard({ bucket, now, onTryNow }: { bucket: BucketView; now: number; onTryNow: () => void }) {
  const title = bucket.shared && bucket.models.length > 1 ? providerName(bucket.provider) : modelLabel(bucket.provider, bucket.models[0]);
  const subtitle = bucket.shared && bucket.models.length > 1
    ? `One limit shared by ${bucket.models.length} ${bucket.models.length === 1 ? "model" : "models"}`
    : providerName(bucket.provider);
  return (
    <Card className="min-w-0">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: seriesColor(bucket.provider) }} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{title}</p>
          <p className="truncate text-xs text-muted">{subtitle}</p>
        </div>
        <StateBadge bucket={bucket} now={now} />
      </div>

      {bucket.status.state === "cooling_down" && bucket.status.reason && (
        <p className="mt-2 text-xs text-muted">{bucket.status.reason}</p>
      )}

      {bucket.meters.length === 0 ? (
        <p className="mt-4 text-xs text-muted">No known limits for this one. SynqAI rests it when the provider says so.</p>
      ) : (
        <div className="mt-4 space-y-3">
          {bucket.meters.map((m) => (
            <MeterRow key={m.label} meter={m} now={now} />
          ))}
        </div>
      )}

      {bucket.status.state === "cooling_down" && (
        <button type="button" onClick={onTryNow} className={`${buttonSecondary} mt-4 !h-8 text-xs`}>
          <RefreshCw className="size-3.5" aria-hidden="true" />
          Try it now
        </button>
      )}
      {bucket.status.state === "key_invalid" && (
        <Link href="/setup" className={`${buttonSecondary} mt-4 !h-8 text-xs`}>
          <KeyRound className="size-3.5" aria-hidden="true" />
          Fix the key
        </Link>
      )}
    </Card>
  );
}

function MeterRow({ meter, now }: { meter: Meter; now: number }) {
  const share = Math.min(1, meter.used / meter.limit);
  const tone = share >= 1 ? "var(--danger)" : share >= 0.8 ? "var(--warn)" : "var(--accent)";
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-xs">
        <span className="text-muted">{meter.label}</span>
        <span className="tabular-nums">
          <span className="font-semibold">{compact.format(meter.used)}</span>
          <span className="text-muted"> used · </span>
          <span className="font-semibold">{compact.format(Math.max(0, meter.limit - meter.used))}</span>
          <span className="text-muted"> left of {compact.format(meter.limit)}</span>
        </span>
      </div>
      <div
        className="mt-1.5 h-2 overflow-hidden rounded-full"
        style={{ background: `color-mix(in oklab, ${tone} 16%, transparent)` }}
        role="meter"
        aria-label={meter.label}
        aria-valuemin={0}
        aria-valuemax={meter.limit}
        aria-valuenow={meter.used}
      >
        <div
          className="bar-ease h-full rounded-full"
          style={{ width: `${share * 100}%`, background: tone }}
        />
      </div>
      {meter.used > 0 && meter.freesAt && meter.freesAt > now && (
        <p className="mt-1 text-[11px] text-muted">Oldest use counts until {formatTime(meter.freesAt)}</p>
      )}
    </div>
  );
}
