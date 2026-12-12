/**
 * Fits a conversation into a model's context window.
 *
 * When switching from a 1M-token model (Gemini) to a 131K one (Mistral), the
 * whole history may not fit. We keep the system prompt and the newest
 * messages, and drop the oldest until it fits. The conversation must start
 * with a user message (Gemini and Claude require it), so a leading
 * assistant message is dropped too.
 */
import type { ChatMessage } from "../providers/types";
import { estimateMessages } from "./tokens";

export interface Trimmed {
  messages: ChatMessage[];
  /** How many older messages were left out. */
  dropped: number;
}

/** Returns null when even the newest message alone doesn't fit. */
export function trimToFit(messages: ChatMessage[], maxInputTokens: number): Trimmed | null {
  const system = messages.filter((m) => m.role === "system");
  let rest = messages.filter((m) => m.role !== "system");
  let dropped = 0;

  while (rest.length > 1 && estimateMessages([...system, ...rest]) > maxInputTokens) {
    rest = rest.slice(1);
    dropped++;
  }
  while (rest.length > 1 && rest[0].role === "assistant") {
    rest = rest.slice(1);
    dropped++;
  }
  const result = [...system, ...rest];
  if (estimateMessages(result) > maxInputTokens) return null;
  return { messages: result, dropped };
}
