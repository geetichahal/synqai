/**
 * Prompt improver: rewrites a user's draft question so a model can answer
 * it well. The rewrite is only a suggestion; the user decides whether to use it.
 */
import type { ChatMessage } from "../providers/types";

export type ImproveStyle = "specific" | "structured" | "detailed";

export const STYLES: { id: ImproveStyle; label: string; hint: string }[] = [
  { id: "specific", label: "More specific", hint: "Name the topic, level and exact question" },
  { id: "structured", label: "Structured", hint: "Goal, context, what to cover, format" },
  { id: "detailed", label: "More detailed", hint: "Ask for depth, examples and a self-check" },
];

const RULES = `You improve questions that people write to an AI assistant.
Rewrite the user's draft so an AI model can give a clear, useful answer.
Rules:
- Do NOT answer the question. Output only the rewritten prompt.
- Write it as the user, in the first person, in the same language as the draft.
- Keep the user's intent. Don't invent facts, numbers, code or other details they didn't give. Where something important is missing, add a short placeholder in square brackets for them to fill in, like [your deadline] or [your audience].
- Use the recent conversation, if given, only to make vague words like "this" or "it" concrete.
- No preamble, no quotes, no notes about what you changed.`;

const STYLE_RULES: Record<ImproveStyle, string> = {
  specific:
    "Style: specific. Make it precise: the exact topic, what exactly they want to know, the level to pitch it at (if it matters), and any constraints. Keep it short: one to three sentences.",
  structured:
    "Style: structured. Organise it as: one line with the goal; a line of context; a short bulleted list of what the answer should cover; a line saying the format wanted (for example steps, a table or bullet points). Use plain Markdown.",
  detailed:
    "Style: detailed. Expand it to ask for a thorough answer: the explanation depth, a worked example, common mistakes to avoid, and a quick question at the end to check understanding. Keep it to one paragraph plus at most a short list.",
};

/** How much of the recent conversation to show the improver, so "this" and "it" make sense. */
const CONTEXT_MESSAGES = 4;
const CONTEXT_CHARS = 600;

export function buildImproveMessages(draft: string, style: ImproveStyle, recent: ChatMessage[] = []): ChatMessage[] {
  const context = recent
    .filter((m) => m.role !== "system")
    .slice(-CONTEXT_MESSAGES)
    .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content.length > CONTEXT_CHARS ? m.content.slice(0, CONTEXT_CHARS) + "…" : m.content}`)
    .join("\n");
  const body = [
    context && `Recent conversation (for reference only):\n<conversation>\n${context}\n</conversation>`,
    `The user's draft to rewrite:\n<draft>\n${draft.trim()}\n</draft>`,
  ]
    .filter(Boolean)
    .join("\n\n");
  return [
    { role: "system", content: `${RULES}\n${STYLE_RULES[style]}` },
    { role: "user", content: body },
  ];
}

/** Removes wrappers models sometimes add anyway: "Improved prompt:", quotes, code fences, <draft> tags. */
export function cleanImproved(output: string): string {
  let s = output.trim();
  s = s.replace(/^```[a-z]*\n([\s\S]*?)\n```$/i, "$1").trim();
  s = s.replace(/^<draft>\s*([\s\S]*?)\s*<\/draft>$/i, "$1").trim();
  s = s.replace(/^(\*\*)?(improved|rewritten|revised|better)( version of the)? (prompt|question|draft)(\*\*)?:?(\*\*)?\s*/i, "").trim();
  if (/^"[\s\S]*"$/.test(s) || /^“[\s\S]*”$/.test(s)) s = s.slice(1, -1).trim();
  return s;
}

// ---------- "This looks unclear" hint ----------

export type ClarityIssue = "too_short" | "vague_reference" | "no_question";

/**
 * Cheap checks, no AI: a nudge to try Improve, never a block.
 * `hasHistory`: earlier messages exist, so "it"/"this" may already be clear.
 */
export function clarityIssues(draft: string, hasHistory = false): ClarityIssue[] {
  const text = draft.trim();
  if (!text) return [];
  const words = text.split(/\s+/).filter(Boolean);
  const issues: ClarityIssue[] = [];
  if (words.length < 4) issues.push("too_short");
  if (!hasHistory && /^(explain|what about|how about|do|fix|solve|help( me)?( with)?)\s+(this|it|that|these|those)\b/i.test(text)) {
    issues.push("vague_reference");
  }
  const asks = /[?]|^(what|why|how|when|where|which|who|can|could|should|is|are|does|do|explain|describe|compare|write|make|give|list|solve|summari[sz]e|help|teach|quiz|create|find|show|define|tell)\b/i;
  if (words.length >= 4 && !asks.test(text)) issues.push("no_question");
  return issues;
}

export function clarityHint(issues: ClarityIssue[]): string | null {
  if (issues.includes("vague_reference")) return "“This” or “it” may be unclear to the model";
  if (issues.includes("too_short")) return "Short questions get general answers";
  if (issues.includes("no_question")) return "It's not clear what you want back";
  return null;
}
