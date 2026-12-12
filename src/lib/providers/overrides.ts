/**
 * Student edits on top of the catalog: their own limits (free tiers change
 * often), and which models their key can't use (from the live model list).
 */
import type { KeyCheck } from "./key-check";
import type { ProviderConfig, ProviderId, QuotaLimits } from "./types";

/** Keyed by "provider" for shared limits or "provider/model" for per-model ones. */
export type LimitOverrides = Record<string, QuotaLimits>;

export function limitKey(provider: ProviderConfig, modelId: string): string {
  return provider.limitScope === "provider" ? provider.id : `${provider.id}/${modelId}`;
}

export function applyLimitOverrides(catalog: ProviderConfig[], overrides: LimitOverrides): ProviderConfig[] {
  if (Object.keys(overrides).length === 0) return catalog;
  return catalog.map((p) =>
    p.limitScope === "provider"
      ? overrides[p.id]
        ? { ...p, limits: overrides[p.id] }
        : p
      : { ...p, models: p.models.map((m) => (overrides[`${p.id}/${m.id}`] ? { ...m, limits: overrides[`${p.id}/${m.id}`] } : m)) },
  );
}

/** "provider/model" for catalog models missing from a successful key check's model list. */
export function unavailableModels(catalog: ProviderConfig[], checks: Partial<Record<ProviderId, KeyCheck>>): string[] {
  return catalog.flatMap((p) => {
    const check = checks[p.id];
    if (!check?.ok || !check.models) return [];
    return p.models.filter((m) => !check.models!.includes(m.id)).map((m) => `${p.id}/${m.id}`);
  });
}
