import { CATALOG } from "../providers/catalog";
import type { ProviderId } from "../providers/types";

export function providerName(id: ProviderId): string {
  return CATALOG.find((p) => p.id === id)?.name ?? id;
}

export function modelLabel(provider: ProviderId, model: string): string {
  return CATALOG.find((p) => p.id === provider)?.models.find((m) => m.id === model)?.label ?? model;
}

export function formatUsd(usd: number): string {
  if (usd === 0) return "$0";
  if (usd < 0.01) return `$${usd.toFixed(4)}`;
  return `$${usd.toFixed(2)}`;
}

/** "in 45s", "in 3 min", "in 2 h" */
export function formatWait(ms: number): string {
  const s = Math.max(1, Math.ceil(ms / 1000));
  if (s < 60) return `in ${s}s`;
  const m = Math.ceil(s / 60);
  if (m < 60) return `in ${m} min`;
  return `in ${Math.ceil(m / 60)} h`;
}
