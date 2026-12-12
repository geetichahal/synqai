/**
 * Default providers, models and free-tier limits.
 *
 * IMPORTANT: free tiers change often. These numbers are starting estimates
 * that users can edit in Settings. They are only used to PREDICT when a
 * provider will run out; the provider's own 429 response is always the final
 * word (see quota/tracker.ts). Model ids should be checked against each
 * provider's live /models list when a key is added (see key-check.ts);
 * models missing from a student's list are skipped automatically.
 *
 * Order matters: within a lane, earlier providers are tried first by default.
 */
import type { ProviderConfig, ProviderId } from "./types";

export const CATALOG: ProviderConfig[] = [
  // ---------- Free lane ----------
  {
    id: "gemini",
    name: "Google Gemini",
    lane: "free",
    limitScope: "model",
    keyUrl: "https://aistudio.google.com/apikey",
    models: [
      {
        id: "gemini-3.5-flash-lite",
        label: "Gemini 3.5 Flash-Lite",
        contextWindow: 1_048_576,
        limits: { requestsPerMinute: 15, requestsPerDay: 1_000, tokensPerMinute: 250_000 },
      },
    ],
  },
  {
    id: "groq",
    name: "Groq",
    lane: "free",
    limitScope: "model",
    keyUrl: "https://console.groq.com/keys",
    models: [
      {
        id: "llama-3.3-70b-versatile",
        label: "Llama 3.3 70B (Groq)",
        contextWindow: 131_072,
        limits: { requestsPerMinute: 30, requestsPerDay: 1_000, tokensPerMinute: 12_000, tokensPerDay: 100_000 },
      },
      {
        id: "openai/gpt-oss-120b",
        label: "GPT-OSS 120B (Groq)",
        contextWindow: 131_072,
        limits: { requestsPerMinute: 30, requestsPerDay: 1_000, tokensPerMinute: 8_000, tokensPerDay: 200_000 },
      },
      {
        id: "llama-3.1-8b-instant",
        label: "Llama 3.1 8B Instant (Groq)",
        contextWindow: 131_072,
        limits: { requestsPerMinute: 30, requestsPerDay: 14_400, tokensPerMinute: 6_000, tokensPerDay: 500_000 },
      },
    ],
  },
  {
    id: "cerebras",
    name: "Cerebras",
    lane: "free",
    limitScope: "model",
    keyUrl: "https://cloud.cerebras.ai",
    models: [
      {
        id: "gpt-oss-120b",
        label: "GPT-OSS 120B (Cerebras)",
        contextWindow: 65_536,
        limits: { requestsPerMinute: 30, requestsPerDay: 14_400, tokensPerMinute: 60_000, tokensPerDay: 1_000_000 },
      },
    ],
  },
  {
    id: "nvidia",
    name: "NVIDIA",
    lane: "free",
    limitScope: "provider",
    limits: { requestsPerMinute: 40 },
    keyUrl: "https://build.nvidia.com",
    models: [
      // Checked against NVIDIA's public model list on 2026-12-12.
      { id: "nvidia/nemotron-3-ultra-550b-a55b", label: "Nemotron 3 Ultra (NVIDIA)", contextWindow: 262_144 },
      { id: "moonshotai/kimi-k3.1-pro", label: "Kimi K3.1 Pro (NVIDIA)", contextWindow: 131_072 },
      { id: "z-ai/glm-5.3-flash", label: "GLM 5.3 Flash (NVIDIA)", contextWindow: 131_072 },
    ],
  },
  {
    id: "mistral",
    name: "Mistral",
    lane: "free",
    limitScope: "provider",
    limits: { requestsPerMinute: 60, tokensPerMinute: 500_000 },
    keyUrl: "https://console.mistral.ai/api-keys",
    models: [{ id: "mistral-small-latest", label: "Mistral Small", contextWindow: 131_072 }],
  },
  {
    id: "openrouter",
    name: "OpenRouter (free models)",
    lane: "free",
    limitScope: "provider",
    // Free models share one daily allowance per account.
    limits: { requestsPerMinute: 20, requestsPerDay: 50 },
    keyUrl: "https://openrouter.ai/settings/keys",
    models: [
      // Checked against OpenRouter's public model list on 2026-12-12.
      { id: "google/gemma-4-31b-it:free", label: "Gemma 4 31B (OpenRouter)", contextWindow: 262_144 },
      { id: "nvidia/nemotron-3-ultra-550b-a55b:free", label: "Nemotron 3 Ultra (OpenRouter)", contextWindow: 262_144 },
    ],
  },

  // ---------- Paid lane (optional, last resort, under a spending cap) ----------
  {
    id: "anthropic",
    name: "Anthropic Claude",
    lane: "paid",
    limitScope: "model",
    keyUrl: "https://platform.claude.com/settings/keys",
    models: [
      { id: "claude-opus-5-5", label: "Claude Opus 5.5", contextWindow: 1_000_000 },
      { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", contextWindow: 1_000_000 },
      { id: "claude-haiku-5-5", label: "Claude Haiku 5.5", contextWindow: 1_000_000 },
    ],
    pricing: {
      "claude-opus-5-5": { inputPerMillion: 4, outputPerMillion: 20 },
      "claude-sonnet-5-5": { inputPerMillion: 2, outputPerMillion: 10 },
      "claude-haiku-5-5": {
        inputPerMillion: 0.1,
        outputPerMillion: 0.5,
        longPrompt: { aboveInputTokens: 100_000, inputPerMillion: 0.5, outputPerMillion: 2.5 },
      },
    },
  },
  {
    id: "openai",
    name: "OpenAI",
    lane: "paid",
    limitScope: "model",
    keyUrl: "https://platform.openai.com/api-keys",
    models: [{ id: "gpt-4.1-mini", label: "GPT-4.1 mini", contextWindow: 1_047_576 }],
    // Check against OpenAI's pricing page; editable in Settings.
    pricing: { "gpt-4.1-mini": { inputPerMillion: 0.4, outputPerMillion: 1.6 } },
  },
];

export function getProvider(id: ProviderId, catalog = CATALOG): ProviderConfig {
  const p = catalog.find((c) => c.id === id);
  if (!p) throw new Error(`Unknown provider: ${id}`);
  return p;
}
