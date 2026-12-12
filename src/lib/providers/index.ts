/**
 * Picks the right adapter for a provider. The router calls createAdapter(id)
 * and never needs to know which API family the provider belongs to.
 */
import { createAnthropicAdapter } from "./anthropic";
import { BASE_URLS } from "./endpoints";
import { createGeminiAdapter } from "./gemini";
import type { FetchFn } from "./http";
import { createOpenAICompatibleAdapter, type OpenAICompatibleOptions } from "./openai-compatible";
import type { ProviderAdapter, ProviderId } from "./types";

type CompatibleId = Exclude<ProviderId, "gemini" | "anthropic">;

export const OPENAI_COMPATIBLE: Record<CompatibleId, Omit<OpenAICompatibleOptions, "id" | "fetchFn">> = {
  groq: { baseUrl: BASE_URLS.groq },
  nvidia: { baseUrl: BASE_URLS.nvidia },
  github: { baseUrl: BASE_URLS.github },
  openrouter: {
    baseUrl: BASE_URLS.openrouter,
    extraHeaders: { "x-title": "SynqAI" }, // app name shown in the user's OpenRouter activity
  },
  cerebras: { baseUrl: BASE_URLS.cerebras },
  mistral: { baseUrl: BASE_URLS.mistral, requestUsage: false },
  openai: { baseUrl: BASE_URLS.openai, maxTokensParam: "max_completion_tokens" },
};

export function createAdapter(id: ProviderId, fetchFn?: FetchFn): ProviderAdapter {
  if (id === "gemini") return createGeminiAdapter(fetchFn);
  if (id === "anthropic") return createAnthropicAdapter(fetchFn);
  return createOpenAICompatibleAdapter({ id, ...OPENAI_COMPATIBLE[id], fetchFn });
}

export * from "./errors";
export * from "./types";
