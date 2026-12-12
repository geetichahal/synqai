/**
 * Anthropic Claude, through the Messages API. Paid lane only.
 *
 * Differences from OpenAI-style APIs:
 *  - the system prompt is a top-level field, not a message
 *  - max_tokens is required
 *  - the stream is typed events (message_start, content_block_delta,
 *    message_delta, error...), and errors can arrive mid-stream
 */
import { classifyHttpError } from "./errors";
import { parseChunk, postForStream, type FetchFn } from "./http";
import { readAnthropicRateLimit } from "./ratelimit";
import { BASE_URLS } from "./endpoints";
import { readSse } from "./sse";
import type { ChatMessage, ProviderAdapter } from "./types";

const API_VERSION = "2023-06-01";
export const DEFAULT_MAX_TOKENS = 4096;

// Mid-stream errors come as types; map them to the HTTP status they stand for.
const ERROR_STATUS: Record<string, number> = {
  rate_limit_error: 429,
  overloaded_error: 529,
  authentication_error: 401,
  permission_error: 403,
  invalid_request_error: 400,
  request_too_large: 413,
};

type AnthropicEvent =
  | { type: "message_start"; message: { usage?: { input_tokens?: number; output_tokens?: number } } }
  | { type: "content_block_delta"; delta: { type: string; text?: string } }
  | { type: "message_delta"; usage?: { output_tokens?: number } }
  | { type: "error"; error: { type: string; message?: string } }
  | { type: "message_stop" | "ping" | "content_block_start" | "content_block_stop" };

export function toAnthropicBody(messages: ChatMessage[], model: string, maxTokens?: number) {
  const system = messages.filter((m) => m.role === "system").map((m) => m.content);
  const body: Record<string, unknown> = {
    model,
    max_tokens: maxTokens ?? DEFAULT_MAX_TOKENS,
    messages: messages
      .filter((m) => m.role !== "system")
      .map((m) => ({ role: m.role, content: m.content })),
    stream: true,
  };
  if (system.length > 0) body.system = system.join("\n\n");
  return body;
}

export function createAnthropicAdapter(fetchFn: FetchFn = (...args) => fetch(...args)): ProviderAdapter {
  return {
    id: "anthropic",
    async *stream(request, apiKey) {
      const res = await postForStream(
        fetchFn,
        `${BASE_URLS.anthropic}/messages`,
        { "x-api-key": apiKey, "anthropic-version": API_VERSION },
        toAnthropicBody(request.messages, request.model, request.maxOutputTokens),
        request.signal,
      );

      const info = readAnthropicRateLimit(res.headers);
      if (info) yield { type: "ratelimit", info };

      let inputTokens = 0;
      let outputTokens = 0;
      for await (const event of readSse(res.body)) {
        const data = parseChunk<AnthropicEvent>(event.data);
        if (data.type === "message_start") {
          inputTokens = data.message.usage?.input_tokens ?? 0;
          outputTokens = data.message.usage?.output_tokens ?? 0;
        } else if (data.type === "content_block_delta") {
          if (data.delta.type === "text_delta" && data.delta.text) yield { type: "text", text: data.delta.text };
        } else if (data.type === "message_delta") {
          // Cumulative count for the whole reply.
          if (data.usage?.output_tokens !== undefined) outputTokens = data.usage.output_tokens;
        } else if (data.type === "error") {
          const status = ERROR_STATUS[data.error.type] ?? 500;
          throw classifyHttpError(status, `${data.error.type}: ${data.error.message ?? ""}`, new Headers());
        } else if (data.type === "message_stop") {
          break;
        }
      }
      yield { type: "usage", usage: { inputTokens, outputTokens } };
    },
  };
}
