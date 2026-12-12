import { describe, expect, it } from "vitest";
import { ProviderError } from "./errors";
import { createAdapter } from "./index";
import { createOpenAICompatibleAdapter } from "./openai-compatible";
import { collect, cut, fakeFetch, requestOf, sse, streamResponse } from "./test-utils";

const messages = [
  { role: "system" as const, content: "Be brief." },
  { role: "user" as const, content: "Hi" },
];

const reply = sse(
  [
    { choices: [{ delta: { role: "assistant", content: "" } }] },
    { choices: [{ delta: { content: "Hello" } }] },
    { choices: [{ delta: { content: " there!" } }] },
    { choices: [], usage: { prompt_tokens: 12, completion_tokens: 3 } },
  ],
  { done: true },
);

function groq(response: Response | (() => Response)) {
  const fetchFn = fakeFetch(response);
  return { fetchFn, adapter: createAdapter("groq", fetchFn) };
}

describe("OpenAI-compatible adapter", () => {
  it("sends a streaming chat request with the key as a Bearer token", async () => {
    const { fetchFn, adapter } = groq(streamResponse([reply]));
    await collect(adapter.stream({ model: "llama-3.3-70b-versatile", messages, maxOutputTokens: 500 }, "gsk_test"));

    const req = requestOf(fetchFn);
    expect(req.url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect(req.headers.authorization).toBe("Bearer gsk_test");
    expect(req.body).toEqual({
      model: "llama-3.3-70b-versatile",
      messages,
      stream: true,
      max_tokens: 500,
      stream_options: { include_usage: true },
    });
  });

  it("streams text and reports usage at the end", async () => {
    const { adapter } = groq(streamResponse(cut(reply, 9)));
    const { events, text } = await collect(adapter.stream({ model: "m", messages }, "k"));
    expect(text).toBe("Hello there!");
    expect(events.at(-1)).toEqual({ type: "usage", usage: { inputTokens: 12, outputTokens: 3 } });
  });

  it("passes on rate-limit headers first", async () => {
    const { adapter } = groq(
      streamResponse([reply], { headers: { "x-ratelimit-remaining-requests": "99" } }),
    );
    const { events } = await collect(adapter.stream({ model: "m", messages }, "k"));
    expect(events[0]).toEqual({ type: "ratelimit", info: { remainingRequests: 99 } });
  });

  it("turns a 429 into a rate_limit error with the wait time", async () => {
    const { adapter } = groq(
      new Response('{"error":{"message":"Rate limit reached"}}', { status: 429, headers: { "retry-after": "12" } }),
    );
    const err = await collect(adapter.stream({ model: "m", messages }, "k")).catch((e) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err.kind).toBe("rate_limit");
    expect(err.retryAfterMs).toBe(12_000);
  });

  it("catches errors sent inside the stream after a 200 (OpenRouter)", async () => {
    const body = sse([
      { choices: [{ delta: { content: "Hel" } }] },
      { error: { code: 429, message: "Provider rate limited" } },
    ]);
    const adapter = createAdapter("openrouter", fakeFetch(streamResponse([body])));
    const err = await collect(adapter.stream({ model: "m", messages }, "k")).catch((e) => e);
    expect(err.kind).toBe("rate_limit");
  });

  it("turns a failed connection into a network error", async () => {
    const fetchFn = fakeFetch(() => {
      throw new TypeError("fetch failed");
    });
    const adapter = createAdapter("nvidia", fetchFn);
    const err = await collect(adapter.stream({ model: "m", messages }, "k")).catch((e) => e);
    expect(err.kind).toBe("network");
  });

  it("lets a user's Stop (AbortError) through unchanged", async () => {
    const abort = new DOMException("The operation was aborted.", "AbortError");
    const fetchFn = fakeFetch(() => {
      throw abort;
    });
    const adapter = createAdapter("groq", fetchFn);
    const err = await collect(adapter.stream({ model: "m", messages }, "k")).catch((e) => e);
    expect(err).toBe(abort);
  });

  it("treats a broken chunk as a server error", async () => {
    const { adapter } = groq(streamResponse(["data: {not json\n\n"]));
    const err = await collect(adapter.stream({ model: "m", messages }, "k")).catch((e) => e);
    expect(err.kind).toBe("server");
  });

  it("uses max_completion_tokens for OpenAI", async () => {
    const fetchFn = fakeFetch(streamResponse([reply]));
    await collect(createAdapter("openai", fetchFn).stream({ model: "m", messages, maxOutputTokens: 100 }, "k"));
    const { body } = requestOf(fetchFn);
    expect(body.max_completion_tokens).toBe(100);
    expect(body.max_tokens).toBeUndefined();
  });

  it("can skip stream_options for providers that reject it", async () => {
    const fetchFn = fakeFetch(streamResponse([reply]));
    const adapter = createOpenAICompatibleAdapter({ id: "mistral", baseUrl: "https://x", requestUsage: false, fetchFn });
    await collect(adapter.stream({ model: "m", messages }, "k"));
    expect(requestOf(fetchFn).body.stream_options).toBeUndefined();
  });

  it("points each provider at its own URL", async () => {
    const expected = {
      groq: "https://api.groq.com/openai/v1/chat/completions",
      nvidia: "https://integrate.api.nvidia.com/v1/chat/completions",
      github: "https://models.github.ai/inference/chat/completions",
      openrouter: "https://openrouter.ai/api/v1/chat/completions",
      cerebras: "https://api.cerebras.ai/v1/chat/completions",
      mistral: "https://api.mistral.ai/v1/chat/completions",
      openai: "https://api.openai.com/v1/chat/completions",
    } as const;
    for (const [id, url] of Object.entries(expected)) {
      const fetchFn = fakeFetch(() => streamResponse([reply]));
      await collect(createAdapter(id as keyof typeof expected, fetchFn).stream({ model: "m", messages }, "k"));
      expect(requestOf(fetchFn).url).toBe(url);
    }
  });
});
