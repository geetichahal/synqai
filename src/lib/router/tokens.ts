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

/** Generous per-message allowance for role markers and formatting, for the upper bound. */
export const MAX_MESSAGE_OVERHEAD = 10;

const utf8 = new TextEncoder();

/**
 * The most tokens a text can possibly be: its size in UTF-8 bytes. The
 * paid providers' tokenizers (byte-level BPE) never make a token smaller
 * than one byte. The estimate above can be 2–3× too low for code, hex
 * strings, Hindi or emoji; this can't, so the spending cap uses it.
 */
export function maxTokens(text: string): number {
  return utf8.encode(text).length;
}

export function maxMessageTokens(messages: ChatMessage[]): number {
  return messages.reduce((n, m) => n + maxTokens(m.content) + MAX_MESSAGE_OVERHEAD, 0);
}
