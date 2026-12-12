import { describe, expect, it } from "vitest";
import { createGeminiAdapter, toGeminiBody } from "./gemini";
import { collect, cut, fakeFetch, requestOf, sse, streamResponse } from "./test-utils";

const messages = [
  { role: "system" as const, content: "Be brief." },
  { role: "user" as const, content: "Hi" },
  { role: "assistant" as const, content: "Hello!" },
  { role: "user" as const, content: "What's 2+2?" },
];

const reply = sse([
  { candidates: [{ content: { parts: [{ text: "Let me think", thought: true }] } }] },
  { candidates: [{ content: { parts: [{ text: "2+2 " }] } }], usageMetadata: { promptTokenCount: 20 } },
  {
    candidates: [{ content: { parts: [{ text: "is 4." }] } }],
    usageMetadata: { promptTokenCount: 20, candidatesTokenCount: 5, thoughtsTokenCount: 30 },
  },
]);

describe("toGeminiBody", () => {
  it("moves the system prompt out and renames assistant to model", () => {
    expect(toGeminiBody(messages, 256)).toEqual({
      systemInstruction: { parts: [{ text: "Be brief." }] },
      contents: [
        { role: "user", parts: [{ text: "Hi" }] },
        { role: "model", parts: [{ text: "Hello!" }] },
        { role: "user", parts: [{ text: "What's 2+2?" }] },
      ],
      generationConfig: { maxOutputTokens: 256 },
    });
  });

  it("leaves out optional fields when unused", () => {
    expect(toGeminiBody([{ role: "user", content: "x" }])).toEqual({
      contents: [{ role: "user", parts: [{ text: "x" }] }],
    });
  });
});

describe("Gemini adapter", () => {
  it("sends the key in a header, not the URL", async () => {
    const fetchFn = fakeFetch(streamResponse([reply]));
    await collect(createGeminiAdapter(fetchFn).stream({ model: "models/gemini-x", messages }, "AIza_test"));
    const req = requestOf(fetchFn);
    expect(req.url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-x:streamGenerateContent?alt=sse",
    );
    expect(req.url).not.toContain("AIza_test");
    expect(req.headers["x-goog-api-key"]).toBe("AIza_test");
  });

  it("streams answer text, skips thoughts, and counts thinking tokens as output", async () => {
    const adapter = createGeminiAdapter(fakeFetch(streamResponse(cut(reply, 11))));
    const { events, text } = await collect(adapter.stream({ model: "m", messages }, "k"));
    expect(text).toBe("2+2 is 4.");
    expect(events.at(-1)).toEqual({ type: "usage", usage: { inputTokens: 20, outputTokens: 35 } });
  });

  it("reports a 429 with Gemini's retryDelay", async () => {
    const body = JSON.stringify({
      error: {
        code: 429,
        status: "RESOURCE_EXHAUSTED",
        details: [{ "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "41s" }],
      },
    });
    const adapter = createGeminiAdapter(fakeFetch(new Response(body, { status: 429 })));
    const err = await collect(adapter.stream({ model: "m", messages }, "k")).catch((e) => e);
    expect(err.kind).toBe("rate_limit");
    expect(err.retryAfterMs).toBe(41_000);
  });

  it("treats a bad key (400 API_KEY_INVALID) as an auth error", async () => {
    const body = '{"error":{"code":400,"message":"API key not valid. Please pass a valid API key.","status":"INVALID_ARGUMENT"}}';
    const adapter = createGeminiAdapter(fakeFetch(new Response(body, { status: 400 })));
    const err = await collect(adapter.stream({ model: "m", messages }, "k")).catch((e) => e);
    expect(err.kind).toBe("auth");
  });

  it("reports a blocked prompt as a bad request", async () => {
    const adapter = createGeminiAdapter(fakeFetch(streamResponse([sse([{ promptFeedback: { blockReason: "SAFETY" } }])])));
    const err = await collect(adapter.stream({ model: "m", messages }, "k")).catch((e) => e);
    expect(err.kind).toBe("bad_request");
    expect(err.message).toContain("SAFETY");
  });
});
