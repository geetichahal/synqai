/**
 * "Test key": checks a key works and, where possible, which models it can use.
 *
 * The model list matters: free catalogs change, so a model in our catalog
 * may not exist for this key. Those models are then skipped by the router
 * instead of failing in the middle of a chat.
 */
import { CATALOG } from "./catalog";
import { BASE_URLS } from "./endpoints";
import { classifyHttpError, ProviderError, type ProviderErrorKind } from "./errors";
import type { FetchFn } from "./http";
import { createAdapter } from "./index";
import type { ProviderId } from "./types";

export type KeyCheck =
  | {
      ok: true;
      checkedAt: number;
      /** Model ids this key can use, when the provider lists them. */
      models?: string[];
      /** e.g. "Key works, but it's rate limited right now." */
      note?: string;
    }
  | { ok: false; checkedAt: number; kind: ProviderErrorKind; message: string };

const ANTHROPIC_VERSION = "2023-06-01";

function authHeaders(provider: ProviderId, key: string): Record<string, string> {
  if (provider === "gemini") return { "x-goog-api-key": key };
  if (provider === "anthropic") return { "x-api-key": key, "anthropic-version": ANTHROPIC_VERSION };
  return { authorization: `Bearer ${key}` };
}

function modelsUrl(provider: ProviderId): string {
  if (provider === "gemini") return `${BASE_URLS.gemini}/models?pageSize=1000`;
  if (provider === "anthropic") return `${BASE_URLS.anthropic}/models?limit=1000`;
  return `${BASE_URLS[provider]}/models`;
}

/** Pulls model ids out of the different list formats. */
export function parseModelIds(provider: ProviderId, body: unknown): string[] {
  const b = body as { data?: { id?: string }[]; models?: { name?: string }[] };
  if (provider === "gemini") return (b.models ?? []).flatMap((m) => (m.name ? [m.name.replace(/^models\//, "")] : []));
  return (b.data ?? []).flatMap((m) => (m.id ? [m.id] : []));
}

const FRIENDLY: Record<ProviderErrorKind, string> = {
  auth: "This key was rejected. Check that you copied all of it.",
  rate_limit: "Key works, but it's rate limited right now.",
  network: "Couldn't reach the provider. Check your connection.",
  server: "The provider is having problems. Try again in a minute.",
  context_length: "Unexpected reply from the provider.",
  bad_request: "The provider refused the test request.",
};

function failure(err: ProviderError, now: number): KeyCheck {
  // Being rate limited proves the key is real.
  if (err.kind === "rate_limit") return { ok: true, checkedAt: now, note: FRIENDLY.rate_limit };
  return { ok: false, checkedAt: now, kind: err.kind, message: FRIENDLY[err.kind] };
}

async function get(fetchFn: FetchFn, url: string, headers: Record<string, string>): Promise<Response> {
  try {
    return await fetchFn(url, { headers });
  } catch {
    throw new ProviderError("network", "network");
  }
}

/**
 * A 1-token chat request. Uses a catalog model, preferring one the provider
 * still lists (a retired model answers "410 Gone" before checking the key).
 */
async function ping(provider: ProviderId, key: string, fetchFn: FetchFn, available?: string[]): Promise<void> {
  const ours = CATALOG.find((p) => p.id === provider)?.models.map((m) => m.id) ?? [];
  const model = (available ? ours.find((id) => available.includes(id)) : undefined) ?? ours[0];
  if (!model) throw new ProviderError("bad_request", "No model to test with");
  const stream = createAdapter(provider, fetchFn).stream({ model, messages: [{ role: "user", content: "Hi" }], maxOutputTokens: 1 }, key);
  for await (const event of stream) void event;
}

async function listModels(provider: ProviderId, key: string, fetchFn: FetchFn): Promise<string[] | "no-list"> {
  const res = await get(fetchFn, modelsUrl(provider), authHeaders(provider, key));
  if (res.status === 404 || res.status === 405) return "no-list";
  if (!res.ok) throw classifyHttpError(res.status, await res.text().catch(() => ""), res.headers);
  try {
    return parseModelIds(provider, await res.json());
  } catch {
    return "no-list";
  }
}

export async function checkKey(
  provider: ProviderId,
  key: string,
  fetchFn: FetchFn = (...args) => fetch(...args),
  now: () => number = Date.now,
): Promise<KeyCheck> {
  try {
    if (provider === "openrouter") {
      // /models is public there, so check the key itself first.
      const res = await get(fetchFn, `${BASE_URLS.openrouter}/key`, authHeaders(provider, key));
      if (!res.ok) throw classifyHttpError(res.status, await res.text().catch(() => ""), res.headers);
    }
    const models = await listModels(provider, key, fetchFn);
    if (models === "no-list") {
      await ping(provider, key, fetchFn);
      return { ok: true, checkedAt: now() };
    }
    // NVIDIA's model list is public, so a tiny request is what proves the key.
    if (provider === "nvidia") await ping(provider, key, fetchFn, models);
    return { ok: true, checkedAt: now(), models };
  } catch (e) {
    if (e instanceof ProviderError) return failure(e, now());
    return { ok: false, checkedAt: now(), kind: "network", message: FRIENDLY.network };
  }
}
