/**
 * The relay: why the server is involved at all.
 *
 * Some providers block requests made directly from a browser (CORS). So the
 * browser sends each request to our own /api/relay/<provider>/<path>, and the
 * server forwards it unchanged. The server never stores or logs keys or
 * messages; quota, spend and chats all live in the browser.
 */
import { BASE_URLS, isAllowedPath, isProviderId } from "./providers/endpoints";
import type { FetchFn } from "./providers/http";
import type { ProviderId } from "./providers/types";

export const RELAY_PREFIX = "/api/relay";

/** Browser side: provider URL -> relay URL (or null if it isn't a provider URL). */
export function toRelayUrl(url: string): string | null {
  for (const [provider, base] of Object.entries(BASE_URLS)) {
    if (url.startsWith(`${base}/`)) return `${RELAY_PREFIX}/${provider}/${url.slice(base.length + 1)}`;
  }
  return null;
}

/** Server side: relay path -> provider URL, or null if it isn't allowed. */
export function relayTarget(provider: string, path: string[], search: string): string | null {
  if (!isProviderId(provider)) return null;
  const joined = path.join("/");
  if (!isAllowedPath(provider as ProviderId, joined)) return null;
  return `${BASE_URLS[provider]}/${joined}${search}`;
}

/** A fetch for the adapters that goes through the relay. */
export const relayFetch: FetchFn = (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  return fetch(toRelayUrl(url) ?? url, init);
};
