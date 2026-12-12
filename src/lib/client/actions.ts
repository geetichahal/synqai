"use client";
/**
 * Things the setup and settings pages do to the stores, in one place.
 */
import { useMemo } from "react";
import { CATALOG } from "../providers/catalog";
import { checkKey, type KeyCheck } from "../providers/key-check";
import { applyLimitOverrides, unavailableModels } from "../providers/overrides";
import type { ProviderConfig, ProviderId } from "../providers/types";
import { relayFetch } from "../relay";
import { checksStore, keysStore, limitsStore, quotaStore, useStore } from "./store";

/** Saves (or removes) a key. A new key gets a fresh start: old errors and checks no longer apply. */
export function saveKey(provider: ProviderId, value: string): void {
  const key = value.trim();
  const previous = keysStore.get()[provider];
  if (key === (previous ?? "")) return;
  keysStore.set((k) => {
    const next = { ...k };
    if (key) next[provider] = key;
    else delete next[provider];
    return next;
  });
  checksStore.set((c) => {
    const next = { ...c };
    delete next[provider];
    return next;
  });
  quotaStore.set((q) => {
    if (!q?.authFailed[provider]) return q;
    const authFailed = { ...q.authFailed };
    delete authFailed[provider];
    return { ...q, authFailed };
  });
}

export async function testKey(provider: ProviderId): Promise<KeyCheck | undefined> {
  const key = keysStore.get()[provider];
  if (!key) return undefined;
  const result = await checkKey(provider, key, relayFetch);
  checksStore.set((c) => ({ ...c, [provider]: result }));
  return result;
}

/** The catalog with the student's limit edits applied. */
export function useCatalog(): ProviderConfig[] {
  const limits = useStore(limitsStore);
  return useMemo(() => applyLimitOverrides(CATALOG, limits), [limits]);
}

/** Catalog models the student's keys can't use (from live model lists). */
export function useUnavailable(catalog: ProviderConfig[]): Set<string> {
  const checks = useStore(checksStore);
  return useMemo(() => new Set(unavailableModels(catalog, checks)), [catalog, checks]);
}
