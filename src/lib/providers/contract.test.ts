/**
 * The same contract, checked for every one of the 8 providers: each adapter
 * must stream text and usage, map every kind of failure to the right error
 * (so the router knows whether to switch, wait or stop), and never pass a
 * half-broken answer off as complete. Responses are in each API's real format;
 * nothing here calls a provider.
 */
import { describe, expect, it } from "vitest";
import { CATALOG } from "./catalog";
import { BASE_URLS } from "./endpoints";
import { ProviderError } from "./errors";
import { createAdapter } from "./index";
import { collect, cut, fakeFetch, requestOf, sse, streamResponse } from "./test-utils";
import type { ProviderId } from "./types";

const ALL = Object.keys(BASE_URLS) as ProviderId[];

/** A complete reply saying "The answer is 42." in each API family's own wire format. */
function okReply(id: ProviderId): string {
  if (id === "gemini") {
    return sse([
      { candidates: [{ content: { parts: [{ text: "The answer " }] } }] },
      { candidates: [{ content: { parts: [{ text: "is 42." }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 5 } },
    ]);
  }
  if (id === "anthropic") {
    const ev = (e: Record<string, unknown>) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`;
    return [
      ev({ type: "message_start", message: { usage: { input_tokens: 12, output_tokens: 1 } } }),
      ev({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "The answer " } }),
      ev({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "is 42." } }),
      ev({ type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 5 } }),
      ev({ type: "message_stop" }),
    ].join("");
  }
  return sse(
    [
      { choices: [{ delta: { content: "The answer " } }] },
      { choices: [{ delta: { content: "is 42." }, finish_reason: "stop" }] },
      { choices: [], usage: { prompt_tokens: 12, completion_tokens: 5 } },
    ],
    { done: true },
  );
}

const model = (id: ProviderId) => CATALOG.find((p) => p.id === id)!.models[0].id;
const request = (id: ProviderId, extra: Partial<{ signal: AbortSignal }> = {}) => ({
  model: model(id),
  messages: [
    { role: "system" as const, content: "Be brief." },
    { role: "user" as const, content: "What is 6 × 7?" },
  ],
  maxOutputTokens: 100,
  ...extra,
});

async function failure(id: ProviderId, response: Response | (() => Response | Promise<Response>)) {
  const err = await collect(createAdapter(id, fakeFetch(response)).stream(request(id), "test-key")).catch((e) => e);
  expect(err).toBeInstanceOf(ProviderError);
  return err as ProviderError;
}

describe.each(ALL)("%s adapter contract", (id) => {
  it("is in the catalog with at least one model", () => {
    expect(CATALOG.find((p) => p.id === id)?.models.length).toBeGreaterThan(0);
  });

  it("calls only its own provider's address, with the key in a header (never the URL)", async () => {
    const fetchFn = fakeFetch(streamResponse([okReply(id)]));
    await collect(createAdapter(id, fetchFn).stream(request(id), "secret-key-123"));
    const req = requestOf(fetchFn);
    expect(req.url.startsWith(BASE_URLS[id] + "/")).toBe(true);
    expect(req.url).not.toContain("secret-key-123");
    expect(JSON.stringify(req.headers)).toContain("secret-key-123");
  });

  it("sends the whole conversation", async () => {
    const fetchFn = fakeFetch(streamResponse([okReply(id)]));
    await collect(createAdapter(id, fetchFn).stream(request(id), "k"));
    const body = JSON.stringify(requestOf(fetchFn).body);
    expect(body).toContain("Be brief.");
    expect(body).toContain("What is 6 × 7?");
  });

  it("streams the full answer and reports token usage, even when chunks split mid-line", async () => {
    for (const size of [1, 7, 4096]) {
      const { events, text } = await collect(createAdapter(id, fakeFetch(streamResponse(cut(okReply(id), size)))).stream(request(id), "k"));
      expect(text).toBe("The answer is 42.");
      const usage = events.find((e) => e.type === "usage");
      expect(usage).toEqual({ type: "usage", usage: { inputTokens: 12, outputTokens: 5 } });
    }
  });

  it("handles non-English text and emoji split across byte chunks", async () => {
    const reply = okReply(id).replace("is 42.", "是 42 🎉");
    const bytes = new TextEncoder().encode(reply);
    const chunks = Array.from({ length: Math.ceil(bytes.length / 3) }, (_, i) => bytes.slice(i * 3, i * 3 + 3));
    const { text } = await collect(createAdapter(id, fakeFetch(streamResponse(chunks))).stream(request(id), "k"));
    expect(text).toBe("The answer 是 42 🎉");
  });

  it("maps a wrong key (401) to an auth error", async () => {
    const err = await failure(id, streamResponse([JSON.stringify({ error: { message: "Invalid API key" } })], { status: 401 }));
    expect(err.kind).toBe("auth");
  });

  it("maps 429 to a rate limit with the wait time", async () => {
    const err = await failure(id, streamResponse([JSON.stringify({ error: { message: "Too many requests" } })], { status: 429, headers: { "retry-after": "7" } }));
    expect(err.kind).toBe("rate_limit");
    expect(err.retryAfterMs).toBe(7000);
  });

  it("maps a 5xx to a server error", async () => {
    const err = await failure(id, streamResponse(["upstream failure"], { status: 503 }));
    expect(err.kind).toBe("server");
  });

  it("maps a too-long conversation to a context-length error", async () => {
    const message =
      id === "anthropic" ? "prompt is too long: 250000 tokens > 200000 maximum" : id === "gemini" ? "The input token count (2000000) exceeds the maximum number of tokens allowed" : "This model's maximum context length is 8192 tokens";
    const err = await failure(id, streamResponse([JSON.stringify({ error: { message } })], { status: 400 }));
    expect(err.kind).toBe("context_length");
  });

  it("maps a refused connection to a network error", async () => {
    const err = await failure(id, () => Promise.reject(new TypeError("fetch failed")));
    expect(err.kind).toBe("network");
  });

  it("lets the student's Stop through as an abort, not a provider failure", async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchFn = fakeFetch(() => Promise.reject(new DOMException("The operation was aborted.", "AbortError")));
    const err = await collect(createAdapter(id, fetchFn).stream(request(id, { signal: controller.signal }), "k")).catch((e) => e);
    expect(err).not.toBeInstanceOf(ProviderError);
    expect(err.name).toBe("AbortError");
  });

  it("treats a stream with garbage instead of JSON as a server error", async () => {
    const err = await failure(id, streamResponse(["data: {not json at all\n\n"]));
    expect(err.kind).toBe("server");
  });
});
