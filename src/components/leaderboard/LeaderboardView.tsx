"use client";
/**
 * Model leaderboard: which models work best for this user, from their
 * own answers, votes and compare picks. Everything is read from this browser.
 */
import { ArrowRight, Trophy } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { seriesColor } from "@/components/dashboard/UsageChart";
import { Badge, PageHeader, PageShell, buttonSecondary, inputClass } from "@/components/ui";
import { useCatalog } from "@/lib/client/actions";
import { modelLabel, providerName } from "@/lib/client/labels";
import { runsStore, settingsStore, useStore } from "@/lib/client/store";
import { useNow } from "@/lib/client/use-now";
import {
  bestByTopic,
  buildLeaderboard,
  MIN_ANSWERS,
  moveToFront,
  TOPICS,
  WEIGHTS,
  type RankBy,
  type Row,
  type Topic,
} from "@/lib/leaderboard/leaderboard";
import { completeOrder } from "@/lib/router/order";
import type { ModelRef } from "@/lib/router/router";

const DAY = 24 * 60 * 60 * 1000;
const PERIODS = [
  { id: "7", label: "Last 7 days", days: 7 },
  { id: "30", label: "Last 30 days", days: 30 },
  { id: "all", label: "All time", days: 0 },
] as const;
const RANK_BY: { id: RankBy; label: string }[] = [
  { id: "score", label: "Overall score" },
  { id: "satisfaction", label: "Your votes" },
  { id: "reliability", label: "Reliability" },
  { id: "speed", label: "Speed" },
];

const pct = (x: number) => `${Math.round(x * 100)}%`;
const secs = (ms?: number) => (ms === undefined ? "–" : `${(ms / 1000).toFixed(1)} s`);
const tps = (x?: number) => (x === undefined ? "–" : `${Math.round(x)}/s`);
const same = (a: ModelRef, b: ModelRef) => a.provider === b.provider && a.model === b.model;

export function LeaderboardView() {
  const now = useNow();
  const catalog = useCatalog();
  const runs = useStore(runsStore);
  const settings = useStore(settingsStore);
  const [topic, setTopic] = useState<Topic | "all">("all");
  const [period, setPeriod] = useState<(typeof PERIODS)[number]["id"]>("30");
  const [by, setBy] = useState<RankBy>("score");

  const days = PERIODS.find((p) => p.id === period)!.days;
  const since = days && now ? now - days * DAY : undefined;
  const rows = useMemo(() => buildLeaderboard(runs, { topic, since }, by), [runs, topic, since, by]);
  const best = useMemo(() => bestByTopic(runs, since), [runs, since]);
  const ranked = rows.filter((r) => r.ranked);
  const waiting = rows.filter((r) => !r.ranked);
  const votes = rows.reduce((n, r) => n + r.up + r.down + r.rounds, 0);

  // "Try it first": the first free model in Auto order.
  const order = completeOrder(settings.order, catalog);
  const isFree = (r: ModelRef) => catalog.find((p) => p.id === r.provider)?.lane === "free";
  const firstFree = order.find((r) => isFree(r) && !settings.disabled.includes(`${r.provider}/${r.model}`));
  const tryFirst = ({ provider, model }: ModelRef) =>
    settingsStore.set((s) => ({ ...s, order: moveToFront(completeOrder(s.order, catalog), { provider, model }) }));

  const reset = () => {
    if (window.confirm("Clear the leaderboard? Your votes and timings will be deleted. Chats are kept.")) runsStore.set([]);
  };

  return (
    <PageShell wide>
      <PageHeader
        icon={Trophy}
        title="Leaderboard"
        description="Which models work best for you, from your own chats: your 👍 and 👎, the answers you pick in compare mode, how often a model fails, and how fast it starts answering. Counted from your own chats only."
      />

      {now === 0 ? (
        <p className="mt-10 text-sm text-muted">Loading…</p>
      ) : runs.length === 0 ? (
        <Empty />
      ) : (
        <>
          {/* Filters, in one row */}
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <div role="radiogroup" aria-label="Topic" className="flex flex-wrap gap-1 rounded-full border-theme bg-surface p-1 shadow-theme">
              {[{ id: "all" as const, label: "All" }, ...TOPICS].map((t) => (
                <button
                  key={t.id}
                  role="radio"
                  aria-checked={topic === t.id}
                  onClick={() => setTopic(t.id)}
                  className={`rounded-full px-3 py-1 text-sm font-medium transition ${
                    topic === t.id ? "bg-accent text-on-accent" : "text-muted hover:text-text"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-sm text-muted">
              <span className="sr-only">Period</span>
              <select value={period} onChange={(e) => setPeriod(e.target.value as typeof period)} className={`${inputClass} w-auto py-1.5`}>
                {PERIODS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 whitespace-nowrap text-sm text-muted">
              Rank by
              <select value={by} onChange={(e) => setBy(e.target.value as RankBy)} className={`${inputClass} w-auto py-1.5`}>
                {RANK_BY.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Best model per topic */}
          <h2 className="mt-8 text-xs font-semibold uppercase tracking-wider text-muted">Best for you</h2>
          <div className="mt-2 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {TOPICS.map((t) => {
              const top = best[t.id];
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTopic(t.id)}
                  className={`rounded-theme-lg border-theme bg-surface p-4 text-left shadow-theme-sm transition hover:border-accent/40 ${
                    topic === t.id ? "" : ""
                  }`}
                >
                  <p className="text-xs font-medium text-muted">{t.label}</p>
                  {top ? (
                    <>
                      <p className="mt-1 flex items-center gap-1.5 truncate font-semibold">
                        <Dot provider={top.provider} />
                        <span className="truncate">{modelLabel(top.provider, top.model)}</span>
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted">
                        Score {top.score} · {top.answers} answers
                      </p>
                    </>
                  ) : (
                    <p className="mt-1 text-sm text-muted">Not enough answers yet</p>
                  )}
                </button>
              );
            })}
          </div>

          {/* The table */}
          <h2 className="mt-10 font-display text-xl font-semibold">
            {topic === "all" ? "All questions" : `${TOPICS.find((t) => t.id === topic)!.label} questions`}
          </h2>
          {ranked.length === 0 ? (
            <p className="mt-3 text-sm text-muted">
              No model has {MIN_ANSWERS} answers here yet{topic === "all" ? "" : " for this topic"}. Keep chatting and it will fill in.
            </p>
          ) : (
            <>
              <Table rows={ranked} by={by} firstFree={firstFree} isFree={isFree} onTryFirst={tryFirst} />
              <ol className="mt-4 space-y-3 md:hidden">
                {ranked.map((r, i) => (
                  <MobileRow key={`${r.provider}/${r.model}`} row={r} rank={i + 1} first={!!firstFree && same(firstFree, r)} canTry={isFree(r)} onTryFirst={() => tryFirst(r)} />
                ))}
              </ol>
            </>
          )}
          {ranked.length >= 2 && ranked[0].score - ranked[1].score < 5 && (
            <p className="mt-3 text-xs text-muted">
              Close race: the top two are less than 5 points apart, which a few more votes can easily change.
            </p>
          )}
          {votes === 0 && ranked.length > 0 && (
            <p className="mt-3 text-xs text-muted">
              Tip: rate answers with 👍 or 👎 in the chat. Until you do, every model sits at 50% on votes and speed and reliability decide.
            </p>
          )}

          {waiting.length > 0 && (
            <>
              <h3 className="mt-8 text-sm font-semibold">Not ranked yet</h3>
              <p className="text-xs text-muted">A model needs {MIN_ANSWERS} answers here before it gets a rank.</p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {waiting.map((r) => (
                  <li key={`${r.provider}/${r.model}`} className="inline-flex items-center gap-1.5 rounded-full border-theme bg-surface px-3 py-1 text-xs">
                    <Dot provider={r.provider} />
                    {modelLabel(r.provider, r.model)}
                    <span className="text-muted">
                      {r.answers} of {MIN_ANSWERS}
                      {r.limited ? ` · ran out ${r.limited}×` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}

          <details className="mt-10 rounded-theme-lg border-theme bg-surface p-4 text-sm shadow-theme-sm">
            <summary className="cursor-pointer font-semibold">How the score works</summary>
            <ul className="mt-3 list-disc space-y-1.5 pl-5 text-muted">
              <li>
                <strong className="text-text">Your votes ({pct(WEIGHTS.satisfaction)})</strong>: 👍 and answers you chose in compare mode count for a model,
                👎 and compare answers you didn&apos;t choose count against it. It starts at 50% and moves a little with each vote, so one vote
                can&apos;t decide everything. The fastest answer that compare mode picks for you isn&apos;t a vote; choosing one yourself is.
              </li>
              <li>
                <strong className="text-text">Reliability ({pct(WEIGHTS.reliability)})</strong>: answers out of answers plus failures (provider errors
                or no connection). Running out of free quota doesn&apos;t count against a model, and neither does a rejected key.
              </li>
              <li>
                <strong className="text-text">Speed ({pct(WEIGHTS.speed)})</strong>: typical time until the first words. The quickest model in
                the table gets full marks, and each second slower costs a fifth of them.
              </li>
              <li>The topic of each question (code, maths, writing or everyday) is a rough guess from its words.</li>
            </ul>
          </details>

          <div className="mt-6 flex flex-wrap items-center gap-3 text-xs text-muted">
            <span>
              {runs.length.toLocaleString()} answers recorded · {votes} votes here
            </span>
            <button type="button" onClick={reset} className={`${buttonSecondary} ml-auto text-xs`}>
              Clear leaderboard
            </button>
          </div>
        </>
      )}
    </PageShell>
  );
}

function Dot({ provider }: { provider: Row["provider"] }) {
  return <span className="size-2 shrink-0 rounded-full" style={{ background: seriesColor(provider) }} aria-hidden="true" />;
}

function ScoreBar({ score }: { score: number }) {
  return (
    <span className="flex items-center gap-2">
      <span className="font-display text-lg font-semibold tabular-nums">{score}</span>
      <span className="h-1.5 w-full min-w-12 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
        <span className="block h-full rounded-full bg-accent" style={{ width: `${score}%` }} />
      </span>
    </span>
  );
}

function Votes({ row: r }: { row: Row }) {
  return (
    <span className="tabular-nums">
      {pct(r.satisfaction)}
      <span className="block whitespace-nowrap text-[11px] text-muted">
        👍 {r.up} · 👎 {r.down}
        {r.rounds > 0 && ` · picked ${r.wins} of ${r.rounds}`}
      </span>
    </span>
  );
}

function TryFirst({ first, canTry, onClick }: { first: boolean; canTry: boolean; onClick: () => void }) {
  if (first) return <span className="whitespace-nowrap"><Badge tone="accent">★ First in Auto</Badge></span>;
  if (!canTry) return <span className="whitespace-nowrap"><Badge tone="muted">Paid lane</Badge></span>;
  return (
    <button
      type="button"
      onClick={onClick}
      title="Auto mode will try this model before the others"
      className="whitespace-nowrap rounded-full border-theme bg-surface-2 px-3 py-1 text-xs font-semibold transition hover:border-accent/40"
    >
      Try it first
    </button>
  );
}

function Table({
  rows,
  by,
  firstFree,
  isFree,
  onTryFirst,
}: {
  rows: Row[];
  by: RankBy;
  firstFree?: ModelRef;
  isFree: (r: ModelRef) => boolean;
  onTryFirst: (r: ModelRef) => void;
}) {
  const sort = (id: RankBy) => (by === id ? ("descending" as const) : undefined);
  const th = "px-3 py-2 text-left text-xs font-medium text-muted";
  return (
    <div className="mt-4 hidden overflow-hidden rounded-theme-lg border-theme bg-surface shadow-theme-sm md:block">
      <table className="w-full text-sm">
        <thead className="border-b-[length:var(--border-width)] border-grid">
          <tr>
            <th scope="col" className={`${th} w-10`}>#</th>
            <th scope="col" className={th}>Model</th>
 <th scope="col" className={`${th} w-40`} aria-sort={sort("score")}>Score</th>
            <th scope="col" className={th} aria-sort={sort("satisfaction")}>Your votes</th>
            <th scope="col" className={th} aria-sort={sort("reliability")}>Reliability</th>
            <th scope="col" className={th} aria-sort={sort("speed")}>First words</th>
            <th scope="col" className={th}>Writing speed</th>
 <th scope="col" className={th}>Answers</th>
 <th scope="col" className={th}><span className="sr-only">Auto order</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-grid">
          {rows.map((r, i) => (
            <tr key={`${r.provider}/${r.model}`}>
              <td className="px-3 py-3 font-display text-lg font-semibold tabular-nums text-muted">{i + 1}</td>
              <td className="px-3 py-3">
                <p className="flex items-center gap-1.5 font-semibold">
                  <Dot provider={r.provider} />
                  {modelLabel(r.provider, r.model)}
                </p>
                <p className="pl-3.5 text-[11px] text-muted">{providerName(r.provider)}</p>
              </td>
              <td className="px-3 py-3"><ScoreBar score={r.score} /></td>
              <td className="px-3 py-3"><Votes row={r} /></td>
              <td className="px-3 py-3 tabular-nums">
                {pct(r.reliability)}
                {(r.failed > 0 || r.limited > 0) && (
                  <span className="block text-[11px] text-muted">
                    {r.failed > 0 && `${r.failed} failed`}
                    {r.failed > 0 && r.limited > 0 && " · "}
                    {r.limited > 0 && `ran out ${r.limited}×`}
                  </span>
                )}
              </td>
              <td className="px-3 py-3 tabular-nums">{secs(r.medianFirstTokenMs)}</td>
              <td className="px-3 py-3 tabular-nums" title="Tokens per second, once it starts">{tps(r.medianTokensPerSec)}</td>
              <td className="px-3 py-3 tabular-nums">{r.answers}</td>
              <td className="px-3 py-3 text-right">
                <TryFirst first={!!firstFree && same(firstFree, r)} canTry={isFree(r)} onClick={() => onTryFirst(r)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MobileRow({ row: r, rank, first, canTry, onTryFirst }: { row: Row; rank: number; first: boolean; canTry: boolean; onTryFirst: () => void }) {
  return (
    <li className="rounded-theme-lg border-theme bg-surface p-4 shadow-theme-sm">
      <div className="flex items-start gap-3">
        <span className="font-display text-2xl font-semibold tabular-nums text-muted">{rank}</span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 truncate font-semibold">
            <Dot provider={r.provider} />
            <span className="truncate">{modelLabel(r.provider, r.model)}</span>
          </p>
          <p className="pl-3.5 text-[11px] text-muted">{providerName(r.provider)}</p>
        </div>
        <TryFirst first={first} canTry={canTry} onClick={onTryFirst} />
      </div>
      <div className="mt-3"><ScoreBar score={r.score} /></div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        <div>
          <dt className="text-[11px] text-muted">Your votes</dt>
          <dd><Votes row={r} /></dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted">Reliability</dt>
          <dd className="tabular-nums">
            {pct(r.reliability)}
            {r.limited > 0 && <span className="ml-1 text-[11px] text-muted">ran out {r.limited}×</span>}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted">First words</dt>
          <dd className="tabular-nums">{secs(r.medianFirstTokenMs)}</dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted">Answers · speed</dt>
          <dd className="tabular-nums">
            {r.answers} · {tps(r.medianTokensPerSec)}
          </dd>
        </div>
      </dl>
    </li>
  );
}

function Empty() {
  return (
    <div className="mt-10 rounded-theme-lg border-theme bg-surface p-6 text-sm shadow-theme-sm">
      <p className="font-semibold">No answers yet</p>
      <p className="mt-1 text-muted">
        Chat as usual, and rate answers with 👍 or 👎. Try compare mode too: the answer you choose counts as a vote. After a few answers from a
        model, it shows up here, ranked for code, maths, writing and everyday questions.
      </p>
      <Link href="/chat" className="mt-4 inline-flex items-center gap-1.5 font-semibold text-accent hover:underline">
        Go to chat
        <ArrowRight className="size-4" aria-hidden="true" />
      </Link>
    </div>
  );
}
