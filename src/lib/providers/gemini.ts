/**
 * Google Gemini, through its native API (streamGenerateContent).
 *
 * Differences from OpenAI-style APIs:
 *  - roles are "user" and "model", and the system prompt is a separate field
 *  - the key goes in the x-goog-api-key header (never in the URL, where it
 *    could end up in logs)
 *  - "thinking" tokens count against the quota, so they are added to output
 */
import { classifyHttpError, ProviderError } from "./errors";
import { parseChunk, postForStream, type FetchFn } from "./http";
import { readSse } from "./sse";
import type { ChatMessage, ProviderAdapter, Usage } from "./types";

const BASE_URL = "https://generativelanguage.googleapis.com/v1beta";

interface GeminiChunk {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[];
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
  };
  promptFeedback?: { blockReason?: string };
  error?: { code?: number; message?: string };
}

export function toGeminiBody(messages: ChatMessage[], maxOutputTokens?: number) {
  const system = messages.filter((m) => m.role === "system").map((m) => m.content);
  const body: Record<string, unknown> = {
    contents: messages
      .filter((m) => m.role !== "system")
      .map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
  };
  if (system.length > 0) body.systemInstruction = { parts: [{ text: system.join("\n\n") }] };
  if (maxOutputTokens) body.generationConfig = { maxOutputTokens };
  return body;
}

export function createGeminiAdapter(fetchFn: FetchFn = (...args) => fetch(...args)): ProviderAdapter {
  return {
    id: "gemini",
    async *stream(request, apiKey) {
      const model = request.model.replace(/^models\//, "");
      const res = await postForStream(
        fetchFn,
        `${BASE_URL}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`,
        { "x-goog-api-key": apiKey },
        toGeminiBody(request.messages, request.maxOutputTokens),
        request.signal,
      );

      let usage: Usage | undefined;
      for await (const event of readSse(res.body)) {
        const chunk = parseChunk<GeminiChunk>(event.data);
        if (chunk.error) {
          throw classifyHttpError(chunk.error.code ?? 500, JSON.stringify(chunk.error), new Headers());
        }
        if (chunk.promptFeedback?.blockReason) {
          throw new ProviderError("bad_request", `Gemini blocked the prompt (${chunk.promptFeedback.blockReason})`);
        }
        for (const part of chunk.candidates?.[0]?.content?.parts ?? []) {
          if (part.text && !part.thought) yield { type: "text", text: part.text };
        }
        // Usage is cumulative and repeated on chunks: keep the latest.
        const u = chunk.usageMetadata;
        if (u) {
          usage = {
            inputTokens: u.promptTokenCount ?? 0,
            outputTokens: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0),
          };
        }
      }
      if (usage) yield { type: "usage", usage };
    },
  };
}
