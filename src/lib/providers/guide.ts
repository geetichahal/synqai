/**
 * How to get each key, for the /setup page. Kept short and practical; sites
 * change their menus, so steps name the page to reach rather than every click.
 */
import type { ProviderId } from "./types";

export interface ProviderGuide {
  id: ProviderId;
  /** One line on what you get. */
  pitch: string;
  /** "About 2 minutes" */
  time: string;
  /** What you need to sign up. */
  needs: string;
  steps: string[];
  /** Keys from this provider usually start with one of these. Used to catch keys pasted in the wrong box. */
  prefixes?: string[];
  /** Shown first in setup: the easiest, most generous ones. */
  recommended?: boolean;
}

export const GUIDES: ProviderGuide[] = [
  {
    id: "gemini",
    pitch: "Google's fast models with a huge 1M-token memory.",
    time: "About 1 minute",
    needs: "A Google account",
    steps: ["Open Google AI Studio and sign in.", "Click “Get API key”, then “Create API key”.", "Copy the key and paste it below."],
    prefixes: ["AIza"],
    recommended: true,
  },
  {
    id: "groq",
    pitch: "Very fast Llama and GPT-OSS models.",
    time: "About 2 minutes",
    needs: "An email or Google/GitHub account",
    steps: ["Open the Groq console and sign up.", "Go to “API Keys” and click “Create API Key”.", "Copy it straight away (it's shown only once)."],
    prefixes: ["gsk_"],
    recommended: true,
  },
  {
    id: "cerebras",
    pitch: "GPT-OSS 120B, OpenAI's open model, at high speed.",
    time: "About 2 minutes",
    needs: "An email address",
    steps: ["Open Cerebras Cloud and sign up.", "Open “API Keys” in the menu.", "Copy your key."],
    prefixes: ["csk-"],
    recommended: true,
  },
  {
    id: "nvidia",
    pitch: "Nemotron, Kimi and GLM models on NVIDIA's free credits.",
    time: "About 3 minutes",
    needs: "An NVIDIA account (free)",
    steps: ["Open build.nvidia.com and sign in.", "Open any model page and click “Get API Key”.", "Generate the key and copy it."],
    prefixes: ["nvapi-"],
  },
  {
    id: "mistral",
    pitch: "Mistral's models on the free “Experiment” plan.",
    time: "About 3 minutes",
    needs: "An email and a phone number for verification",
    steps: ["Open the Mistral console and sign up.", "Choose the free Experiment plan.", "Go to “API Keys”, create a key and copy it."],
  },
  {
    id: "openrouter",
    pitch: "A rotating set of free models from many labs.",
    time: "About 2 minutes",
    needs: "An email or Google/GitHub account",
    steps: ["Open OpenRouter and sign in.", "Go to “Keys” and click “Create Key”.", "Copy it. Free models allow a limited number of requests per day."],
    prefixes: ["sk-or-"],
  },
  {
    id: "anthropic",
    pitch: "Claude. Paid: uses your own API credits, only when free models are out.",
    time: "About 5 minutes",
    needs: "A Claude Console account with credits",
    steps: ["Open the Claude Console and sign in.", "Add credits under Billing.", "Go to “API keys”, create a key and copy it."],
    prefixes: ["sk-ant-"],
  },
  {
    id: "openai",
    pitch: "OpenAI's GPT models. Paid: uses your own API credits.",
    time: "About 5 minutes",
    needs: "An OpenAI platform account with credits",
    steps: ["Open the OpenAI platform and sign in.", "Add credits under Billing.", "Go to “API keys”, create a key and copy it."],
    prefixes: ["sk-"],
  },
];

export function guideFor(id: ProviderId): ProviderGuide | undefined {
  return GUIDES.find((g) => g.id === id);
}

/**
 * Warns about a likely mix-up, e.g. a Groq key pasted into the Gemini box.
 * Returns the provider the key seems to belong to, or null if it looks fine.
 */
export function looksLikeOtherProvider(id: ProviderId, key: string): ProviderId | null {
  // The longest matching prefix decides, so "sk-ant-" (Claude) wins over "sk-" (OpenAI).
  const all = GUIDES.flatMap((g) => (g.prefixes ?? []).map((p) => ({ id: g.id, p }))).sort((a, b) => b.p.length - a.p.length);
  const match = all.find(({ p }) => key.startsWith(p));
  return match && match.id !== id ? match.id : null;
}
