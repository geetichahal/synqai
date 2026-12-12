/**
 * Rough token counts, used BEFORE sending (to choose a model and trim history).
 * After sending, the provider's real usage numbers are used instead.
 *
 * English averages about 4 characters per token. Other scripts (Hindi,
 * Chinese, emoji...) use far more tokens per character, so each non-ASCII
 * character counts as a whole token. This over-counts a little, which is the
 * safe direction: it trims slightly more rather than overflowing a model.
 */
import type { ChatMessage } from "../providers/types";

/** Per-message overhead for role markers and formatting. */
export const MESSAGE_OVERHEAD = 4;

export function estimateTokens(text: string): number {
  let ascii = 0;
  let other = 0;
  for (const ch of text) {
    if (ch.charCodeAt(0) < 128) ascii++;
    else other++;
  }
  return Math.ceil(ascii / 4) + other;
}

export function estimateMessages(messages: ChatMessage[]): number {
  return messages.reduce((n, m) => n + estimateTokens(m.content) + MESSAGE_OVERHEAD, 0);
}
