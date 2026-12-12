/**
 * The contract every AI provider must follow.
 *
 * The router never talks to Gemini, Groq, NVIDIA, Claude... directly.
 * It only talks to a ProviderAdapter, so adding a provider means writing
 * one adapter, without touching the router.
 */

export type ProviderId =
  | "gemini"
  | "groq"
  | "nvidia"
  | "github"
  | "openrouter"
  | "cerebras"
  | "mistral"
  | "openai"
  | "anthropic";

/** Free providers are used first. Paid ones only as a last resort, under a spending cap. */
export type Lane = "free" | "paid";

export type Role = "system" | "user" | "assistant";

export interface ChatMessage {
  role: Role;
  content: string;
}

export interface ModelInfo {
  /** The id the provider's API expects, e.g. "llama-3.3-70b-versatile". */
  id: string;
  /** Name shown in the model picker. */
  label: string;
  /** Max tokens (input + output) the model accepts. Used to trim history when switching. */
  contextWindow: number;
  /** Free-tier limits for this model, when the provider limits each model separately. */
  limits?: QuotaLimits;
}

/**
 * Free-tier limits. Every field is optional because providers publish
 * different kinds of limits, and they change often, so users can edit them.
 */
export interface QuotaLimits {
  requestsPerMinute?: number;
  requestsPerDay?: number;
  tokensPerMinute?: number;
  tokensPerDay?: number;
}

/** USD per 1 million tokens. Only for the paid lane. */
export interface Pricing {
  inputPerMillion: number;
  outputPerMillion: number;
  /** Some models cost more once the prompt passes a size (e.g. Claude Haiku 5.5 past 100K tokens). */
  longPrompt?: { aboveInputTokens: number; inputPerMillion: number; outputPerMillion: number };
}

/**
 * Where a provider's free limits apply:
 *  - "model": each model has its own allowance (Groq, Gemini, GitHub, Cerebras)
 *  - "provider": one allowance shared by all its models (OpenRouter, NVIDIA, Mistral)
 */
export type LimitScope = "model" | "provider";

export interface ProviderConfig {
  id: ProviderId;
  name: string;
  lane: Lane;
  models: ModelInfo[];
  limitScope: LimitScope;
  /** Shared limits, used when limitScope is "provider". */
  limits?: QuotaLimits;
  /** Paid lane only: per-model prices, keyed by model id. */
  pricing?: Record<string, Pricing>;
  /** Where students get a key. Shown in the onboarding guide. */
  keyUrl: string;
}

export interface ChatRequest {
  model: string;
  messages: ChatMessage[];
  maxOutputTokens?: number;
  signal?: AbortSignal;
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

/** What a provider tells us about its limits in response headers. */
export interface RateLimitInfo {
  remainingRequests?: number;
  remainingTokens?: number;
  /** Epoch ms when the request / token budget refills. */
  requestsResetAt?: number;
  tokensResetAt?: number;
}

/**
 * Responses are streamed as a sequence of events:
 * many "text" chunks, then "usage" (token counts) and "ratelimit" if the
 * provider sends them, so the quota tracker can learn from every reply.
 */
export type StreamEvent =
  | { type: "text"; text: string }
  | { type: "usage"; usage: Usage }
  | { type: "ratelimit"; info: RateLimitInfo };

export interface ProviderAdapter {
  readonly id: ProviderId;
  /**
   * Streams a reply. Must throw a ProviderError (see errors.ts) on failure,
   * so the router can decide whether to switch, wait or give up.
   */
  stream(request: ChatRequest, apiKey: string): AsyncIterable<StreamEvent>;
}
