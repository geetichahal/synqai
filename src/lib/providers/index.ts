/**
 * Picks the right adapter for a provider. The router calls createAdapter(id)
 * and never needs to know which API family the provider belongs to.
 */
import { createAnthropicAdapter } from "./anthropic";
import { createGeminiAdapter } from "./gemini";
import type { FetchFn } from "./http";
import { createOpenAICompatibleAdapter, type OpenAICompatibleOptions } from "./openai-compatible";
import type { ProviderAdapter, ProviderId } from "./types";

type CompatibleId = Exclude<ProviderId, "gemini" | "anthropic">;

export const OPENAI_COMPATIBLE: Record<CompatibleId, Omit<OpenAICompatibleOptions, "id" | "fetchFn">> = {
  groq: { baseUrl: "https://api.groq.com/openai/v1" },
  nvidia: { baseUrl: "https://integrate.api.nvidia.com/v1" },
  github: { baseUrl: "https://models.github.ai/inference" },
  openrouter: {
    baseUrl: "https://openrouter.ai/api/v1",
    extraHeaders: { "x-title": "SynqAI" }, // app name shown in the user's OpenRouter activity
  },
  cerebras: { baseUrl: "https://api.cerebras.ai/v1" },
  mistral: { baseUrl: "https://api.mistral.ai/v1", requestUsage: false },
  openai: { baseUrl: "https://api.openai.com/v1", maxTokensParam: "max_completion_tokens" },
};

export function createAdapter(id: ProviderId, fetchFn?: FetchFn): ProviderAdapter {
  if (id === "gemini") return createGeminiAdapter(fetchFn);
  if (id === "anthropic") return createAnthropicAdapter(fetchFn);
  return createOpenAICompatibleAdapter({ id, ...OPENAI_COMPATIBLE[id], fetchFn });
}

export * from "./errors";
export * from "./types";
