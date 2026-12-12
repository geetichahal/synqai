import { describe, expect, it } from "vitest";
import { createAnthropicAdapter, DEFAULT_MAX_TOKENS, toAnthropicBody } from "./anthropic";
import { collect, cut, fakeFetch, requestOf, streamResponse } from "./test-utils";

const messages = [
  { role: "system" as const, content: "Be brief." },
  { role: "user" as const, content: "Hi" },
];

function events(list: { type: string; [k: string]: unknown }[]): string {
  return list.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join("");
}

const reply = events([
  { type: "message_start", message: { usage: { input_tokens: 15, output_tokens: 1 } } },
  { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
  { type: "ping" },
  { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Hello" } },
  { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: " from Claude" } },
  { type: "content_block_stop", index: 0 },
  { type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 6 } },
  { type: "message_stop" },
]);

describe("toAnthropicBody", () => {
  it("moves the system prompt to the top and always sets max_tokens", () => {
    expect(toAnthropicBody(messages, "claude-x")).toEqual({
      model: "claude-x",
      system: "Be brief.",
      max_tokens: DEFAULT_MAX_TOKENS,
      messages: [{ role: "user", content: "Hi" }],
      stream: true,
    });
  });
});

describe("Anthropic adapter", () => {
  it("sends the key and API version headers", async () => {
    const fetchFn = fakeFetch(streamResponse([reply]));
    await collect(createAnthropicAdapter(fetchFn).stream({ model: "claude-x", messages }, "sk-ant-test"));
    const req = requestOf(fetchFn);
    expect(req.url).toBe("https://api.anthropic.com/v1/messages");
    expect(req.headers["x-api-key"]).toBe("sk-ant-test");
    expect(req.headers["anthropic-version"]).toBe("2023-06-01");
  });

  it("streams text and reports final usage", async () => {
    const adapter = createAnthropicAdapter(fakeFetch(streamResponse(cut(reply, 13))));
    const { events: out, text } = await collect(adapter.stream({ model: "m", messages }, "k"));
    expect(text).toBe("Hello from Claude");
    expect(out.at(-1)).toEqual({ type: "usage", usage: { inputTokens: 15, outputTokens: 6 } });
  });

  it("passes on rate-limit headers", async () => {
    const adapter = createAnthropicAdapter(
      fakeFetch(streamResponse([reply], { headers: { "anthropic-ratelimit-requests-remaining": "4" } })),
    );
    const { events: out } = await collect(adapter.stream({ model: "m", messages }, "k"));
    expect(out[0]).toEqual({ type: "ratelimit", info: { remainingRequests: 4 } });
  });

  it("maps a mid-stream overloaded error to a server error", async () => {
    const body = events([
      { type: "message_start", message: { usage: { input_tokens: 15 } } },
      { type: "error", error: { type: "overloaded_error", message: "Overloaded" } },
    ]);
    const adapter = createAnthropicAdapter(fakeFetch(streamResponse([body])));
    const err = await collect(adapter.stream({ model: "m", messages }, "k")).catch((e) => e);
    expect(err.kind).toBe("server");
  });

  it("maps a mid-stream rate limit error", async () => {
    const body = events([{ type: "error", error: { type: "rate_limit_error", message: "slow down" } }]);
    const adapter = createAnthropicAdapter(fakeFetch(streamResponse([body])));
    const err = await collect(adapter.stream({ model: "m", messages }, "k")).catch((e) => e);
    expect(err.kind).toBe("rate_limit");
  });
});
