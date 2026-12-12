/**
 * One adapter for every provider that speaks the OpenAI Chat Completions API:
 * Groq, NVIDIA, GitHub Models, OpenRouter, Cerebras, Mistral and OpenAI itself.
 * They differ only in base URL and a few small options.
 */
import { classifyHttpError } from "./errors";
import { parseChunk, postForStream, type FetchFn } from "./http";
import { readOpenAIRateLimit } from "./ratelimit";
import { readSse } from "./sse";
import type { ProviderAdapter, ProviderId, Usage } from "./types";

export interface OpenAICompatibleOptions {
  id: ProviderId;
  baseUrl: string;
  extraHeaders?: Record<string, string>;
  /** OpenAI's newer models reject "max_tokens" and want "max_completion_tokens". */
  maxTokensParam?: "max_tokens" | "max_completion_tokens";
  /**
   * Ask for token usage in the last chunk (`stream_options.include_usage`).
   * Turned off for providers that reject unknown fields and send usage anyway.
   */
  requestUsage?: boolean;
  fetchFn?: FetchFn;
}

interface Chunk {
  choices?: { delta?: { content?: string | null } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
  error?: { code?: number | string; message?: string };
}

export function createOpenAICompatibleAdapter(opts: OpenAICompatibleOptions): ProviderAdapter {
  const {
    id,
    baseUrl,
    extraHeaders = {},
    maxTokensParam = "max_tokens",
    requestUsage = true,
    fetchFn = (...args) => fetch(...args),
  } = opts;

  return {
    id,
    async *stream(request, apiKey) {
      const body: Record<string, unknown> = {
        model: request.model,
        messages: request.messages,
        stream: true,
      };
      if (request.maxOutputTokens) body[maxTokensParam] = request.maxOutputTokens;
      if (requestUsage) body.stream_options = { include_usage: true };

      const res = await postForStream(
        fetchFn,
        `${baseUrl}/chat/completions`,
        { authorization: `Bearer ${apiKey}`, ...extraHeaders },
        body,
        request.signal,
      );

      const info = readOpenAIRateLimit(res.headers);
      if (info) yield { type: "ratelimit", info };

      let usage: Usage | undefined;
      for await (const event of readSse(res.body)) {
        if (event.data === "[DONE]") break;
        const chunk = parseChunk<Chunk>(event.data);

        // Some providers (e.g. OpenRouter) report errors inside the stream after a 200.
        if (chunk.error) {
          const status = typeof chunk.error.code === "number" ? chunk.error.code : 500;
          throw classifyHttpError(status, chunk.error.message ?? "stream error", new Headers());
        }

        const text = chunk.choices?.[0]?.delta?.content;
        if (text) yield { type: "text", text };

        if (chunk.usage) {
          usage = {
            inputTokens: chunk.usage.prompt_tokens ?? 0,
            outputTokens: chunk.usage.completion_tokens ?? 0,
          };
        }
      }
      if (usage) yield { type: "usage", usage };
    },
  };
}
