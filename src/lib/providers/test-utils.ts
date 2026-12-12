import { vi } from "vitest";
import type { StreamEvent } from "./types";

const encoder = new TextEncoder();

/** A Response whose body streams the given chunks (bytes or strings), like a real network. */
export function streamResponse(
  chunks: (string | Uint8Array)[],
  init: { status?: number; headers?: Record<string, string> } = {},
): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const c of chunks) controller.enqueue(typeof c === "string" ? encoder.encode(c) : c);
      controller.close();
    },
  });
  return new Response(body, { status: init.status ?? 200, headers: init.headers });
}

/** SSE text for a list of JSON payloads, then optionally `data: [DONE]`. */
export function sse(payloads: unknown[], { done = false } = {}): string {
  const lines = payloads.map((p) => `data: ${JSON.stringify(p)}\n\n`);
  if (done) lines.push("data: [DONE]\n\n");
  return lines.join("");
}

/** Cuts a string into pieces of `size` characters, to test chunk boundaries. */
export function cut(text: string, size: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size));
  return out;
}

/** A fake fetch that returns `response` and records what it was called with. */
export function fakeFetch(response: Response | (() => Response | Promise<Response>)) {
  return vi.fn<typeof fetch>(async () => (typeof response === "function" ? response() : response));
}

export function requestOf(fetchMock: ReturnType<typeof fakeFetch>) {
  const [url, init] = fetchMock.mock.calls[0];
  return {
    url: String(url),
    headers: init?.headers as Record<string, string>,
    body: JSON.parse(String(init?.body)),
  };
}

export async function collect(iter: AsyncIterable<StreamEvent>) {
  const events: StreamEvent[] = [];
  for await (const e of iter) events.push(e);
  const text = events.flatMap((e) => (e.type === "text" ? [e.text] : [])).join("");
  return { events, text };
}
