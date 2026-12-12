"use client";
/**
 * Answered requests per hour for the last 24 hours, stacked by provider.
 * Hand-drawn SVG: bars are drawn at the real pixel width of the card, so text
 * stays the same size on a phone and a laptop.
 */
import { useEffect, useId, useRef, useState } from "react";
import { providerName } from "@/lib/client/labels";
import { niceMax, type HourSlot } from "@/lib/quota/dashboard";
import type { ProviderId } from "@/lib/providers/types";

const HEIGHT = 200;
const PAD = { top: 12, right: 8, bottom: 26, left: 32 };
const GAP = 2; // surface gap between stacked segments
const MAX_BAR = 24;
const RADIUS = 4;

export const seriesColor = (p: ProviderId) => `var(--series-${p})`;

const timeFmt = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });
export const formatTime = (t: number) => timeFmt.format(t);

/** A rectangle with only its top corners rounded (square at the baseline). */
function topRounded(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.min(r, h, w / 2);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

export function UsageChart({ slots, providers }: { slots: HourSlot[]; providers: ProviderId[] }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);
  const tableId = useId();

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const total = slots.reduce((n, s) => n + s.total, 0);
  const top = niceMax(Math.max(...slots.map((s) => s.total)));
  const plotW = Math.max(0, width - PAD.left - PAD.right);
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const band = plotW / slots.length;
  const barW = Math.max(2, Math.min(MAX_BAR, band - 4));
  const y = (v: number) => PAD.top + plotH - (v / top) * plotH;
  const ticks = top === 1 ? [0, 1] : [0, top / 2, top];
  const used = providers.filter((p) => slots.some((s) => s.requests[p]));
  const tip = active !== null ? slots[active] : null;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {used.length > 0 && (
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted" aria-label="Legend">
            {used.map((p) => (
              <li key={p} className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-[3px]" style={{ background: seriesColor(p) }} aria-hidden="true" />
                {providerName(p)}
              </li>
            ))}
          </ul>
        )}
        <div className="flex-1" />
        <button
          type="button"
          onClick={() => setShowTable((x) => !x)}
          aria-expanded={showTable}
          aria-controls={tableId}
          className="text-xs font-medium text-muted underline-offset-4 hover:text-text hover:underline"
        >
          {showTable ? "Hide table" : "Show as table"}
        </button>
      </div>

      <div ref={boxRef} className="relative mt-3" onPointerLeave={() => setActive(null)}>
        {width > 0 && (
          <svg width={width} height={HEIGHT} role="img" aria-label={`Requests answered per hour, last 24 hours: ${total} in total`}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--muted)" : "var(--grid)"} strokeWidth={1} />
                <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted text-[11px] tabular-nums">
                  {t}
                </text>
              </g>
            ))}
            {slots.map((s, i) => {
              const x = PAD.left + i * band + (band - barW) / 2;
              const parts = used.filter((p) => s.requests[p]);
              let base = s.total ? 0 : -1;
              return (
                <g key={s.start} opacity={active === null || active === i ? 1 : 0.45} className="transition-opacity">
                  {parts.map((p, j) => {
                    const n = s.requests[p]!;
                    const y0 = y(base);
                    const y1 = y(base + n);
                    base += n;
                    const last = j === parts.length - 1;
                    // Leave a surface gap above every segment except the top one.
                    const h = Math.max(1, y0 - y1 - (last ? 0 : GAP));
                    const yTop = last ? y1 : y1 + GAP;
                    return (
                      <path
                        key={p}
                        d={last ? topRounded(x, yTop, barW, h, RADIUS) : `M${x},${yTop}h${barW}v${h}h${-barW}Z`}
                        fill={seriesColor(p)}
                      />
                    );
                  })}
                  {/* Hit target: the whole column, wider than the bar. */}
                  <rect
                    x={PAD.left + i * band}
                    y={PAD.top}
                    width={band}
                    height={plotH}
                    fill="transparent"
                    tabIndex={s.total ? 0 : -1}
                    aria-label={`${formatTime(s.start)}: ${s.total} requests`}
                    onPointerEnter={() => setActive(i)}
                    onFocus={() => setActive(i)}
                    onBlur={() => setActive(null)}
                    className="outline-none"
                  />
                </g>
              );
            })}
            {slots.map((s, i) =>
              i % 6 === 0 || i === slots.length - 1 ? (
                <text
                  key={s.start}
                  x={PAD.left + i * band + band / 2}
                  y={HEIGHT - 8}
                  textAnchor={i === slots.length - 1 ? "end" : "middle"}
                  className="fill-muted text-[11px] tabular-nums"
                >
                  {i === slots.length - 1 ? "Now" : formatTime(s.start)}
                </text>
              ) : null,
            )}
          </svg>
        )}

        {total === 0 && width > 0 && (
          <p className="absolute inset-x-0 top-[38%] text-center text-sm text-muted">
            No answers in the last 24 hours yet. Chat, and they show up here.
          </p>
        )}

        {tip && width > 0 && (
          <div
            role="status"
            className="pointer-events-none absolute top-0 z-10 w-44 rounded-[calc(var(--radius)-6px)] border-theme bg-surface p-2.5 text-xs shadow-theme"
            style={{
              left: Math.min(Math.max(0, PAD.left + (active! + 0.5) * band - 88), width - 176),
            }}
          >
            <p className="text-muted">
              {formatTime(tip.start)} – {formatTime(tip.start + 3_600_000)}
            </p>
            <p className="mt-0.5 text-base font-semibold">
              {tip.total} {tip.total === 1 ? "request" : "requests"}
            </p>
            {used
              .filter((p) => tip.requests[p])
              .map((p) => (
                <p key={p} className="mt-1 flex items-center gap-2">
                  <span className="h-0.5 w-3 rounded-full" style={{ background: seriesColor(p) }} aria-hidden="true" />
                  <span className="font-semibold tabular-nums">{tip.requests[p]}</span>
                  <span className="text-muted">{providerName(p)}</span>
                </p>
              ))}
          </div>
        )}
      </div>

      <div id={tableId} hidden={!showTable} className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-xs tabular-nums">
          <thead className="text-muted">
            <tr>
              <th className="py-1.5 pr-3 font-medium">Hour</th>
              {used.map((p) => (
                <th key={p} className="px-3 py-1.5 text-right font-medium">
                  {providerName(p)}
                </th>
              ))}
              <th className="py-1.5 pl-3 text-right font-medium">Total</th>
            </tr>
          </thead>
          <tbody>
            {slots
              .filter((s) => s.total > 0)
              .map((s) => (
                <tr key={s.start} className="border-t border-grid">
                  <td className="py-1.5 pr-3">{formatTime(s.start)}</td>
                  {used.map((p) => (
                    <td key={p} className="px-3 py-1.5 text-right">
                      {s.requests[p] ?? 0}
                    </td>
                  ))}
                  <td className="py-1.5 pl-3 text-right font-semibold">{s.total}</td>
                </tr>
              ))}
          </tbody>
        </table>
        <p className="mt-2 text-[11px] text-muted">
          {total === 0 ? "Nothing to show yet." : "Hours with no requests are left out."}
        </p>
      </div>
    </div>
  );
}
