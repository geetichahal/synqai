import { classifyHttpError, networkError, ProviderError } from "./errors";
import { isAbortError } from "./sse";

export type FetchFn = typeof fetch;

/**
 * POSTs JSON and returns the streaming response, or throws a ProviderError.
 * A user pressing Stop (AbortError) is passed through untouched: it is not
 * a provider failure, so the router must not switch because of it.
 */
export async function postForStream(
  fetchFn: FetchFn,
  url: string,
  headers: Record<string, string>,
  body: unknown,
  signal?: AbortSignal,
): Promise<Response & { body: ReadableStream<Uint8Array> }> {
  let res: Response;
  try {
    res = await fetchFn(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal,
    });
  } catch (e) {
    if (isAbortError(e)) throw e;
    throw networkError(e);
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw classifyHttpError(res.status, text, res.headers);
  }
  if (!res.body) throw new ProviderError("server", "Provider returned an empty response");
  return res as Response & { body: ReadableStream<Uint8Array> };
}

/** Parses one streamed JSON chunk; a broken chunk is the provider's fault. */
export function parseChunk<T>(data: string): T {
  try {
    return JSON.parse(data) as T;
  } catch {
    throw new ProviderError("server", `Malformed stream chunk: ${data.slice(0, 100)}`);
  }
}
