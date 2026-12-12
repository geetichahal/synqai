/**
 * Base URL of every provider API. Shared by the adapters (which call them)
 * and the relay route (which only forwards to these), so they can't drift.
 */
import type { ProviderId } from "./types";

export const BASE_URLS: Record<ProviderId, string> = {
  gemini: "https://generativelanguage.googleapis.com/v1beta",
  groq: "https://api.groq.com/openai/v1",
  nvidia: "https://integrate.api.nvidia.com/v1",
  github: "https://models.github.ai/inference",
  openrouter: "https://openrouter.ai/api/v1",
  cerebras: "https://api.cerebras.ai/v1",
  mistral: "https://api.mistral.ai/v1",
  openai: "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com/v1",
};

/**
 * The only paths the relay forwards, per API family: chat and the model list.
 * Anything else is refused, so the relay can't be used as a general proxy.
 */
const ALLOWED_PATHS: Record<"openai" | "gemini" | "anthropic", RegExp[]> = {
  openai: [/^chat\/completions$/, /^models$/],
  gemini: [/^models\/[\w.-]+:streamGenerateContent$/, /^models$/],
  anthropic: [/^messages$/, /^models$/],
};

export function isAllowedPath(provider: ProviderId, path: string): boolean {
  const family = provider === "gemini" ? "gemini" : provider === "anthropic" ? "anthropic" : "openai";
  return ALLOWED_PATHS[family].some((re) => re.test(path));
}

export function isProviderId(value: string): value is ProviderId {
  return Object.hasOwn(BASE_URLS, value);
}
