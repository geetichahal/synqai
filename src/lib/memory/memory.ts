/**
 * Conversation memory that works the same on every provider.
 *
 * Two parts, both saved in the browser and editable by the user:
 *  - notes: lasting facts about the user ("works as a web developer, prefers short answers"),
 *    carried into every chat
 *  - a summary of this chat's older messages, so a model gets the gist plus
 *    the last few messages in full instead of the whole history
 *
 * Why: free tiers limit tokens per minute (Groq's smaller models allow 6k), so
 * resending a long chat on every question burns quota or gets a model skipped.
 * The summary is plain text in the system message, so any model can use it.
 */
import { FILE_RULES, fileBlock, withFiles, type FileText } from "../files/files";
import type { ChatMessage } from "../providers/types";
import { estimateTokens, MESSAGE_OVERHEAD } from "../router/tokens";

export interface MemoryNote {
  id: string;
  text: string;
  /** "auto": suggested by the model while summarising; "user": typed by the user. */
  source: "auto" | "user";
  createdAt: number;
}

export interface ChatSummary {
  text: string;
  /** Id of the last message the summary covers; later messages are sent in full. */
  coveredUntil: string;
  /** How many messages the summary covers, for the UI. */
  messages: number;
  updatedAt: number;
}

export interface MemoryState {
  enabled: boolean;
  notes: MemoryNote[];
  summary: ChatSummary | null;
}

export const EMPTY_MEMORY: MemoryState = { enabled: true, notes: [], summary: null };

/** Messages always sent in full, newest last. */
export const KEEP_RECENT = 6;
/** Summarise once the older, not-yet-summarised messages are bigger than this. */
export const SUMMARY_TRIGGER_TOKENS = 2500;
export const MAX_NOTES = 30;
const MAX_NOTE_CHARS = 200;

interface Msg {
  id: string;
  role: "user" | "assistant";
  content: string;
  /** Files attached to a question (see lib/files). They are never summarised away. */
  files?: FileText[];
}

const tokensOf = (list: Msg[]) => list.reduce((n, m) => n + estimateTokens(m.content) + MESSAGE_OVERHEAD, 0);

/** Messages after the summary's last covered message (all of them without a summary). */
export function unsummarized<T extends Msg>(history: T[], summary: ChatSummary | null): T[] {
  if (!summary) return history;
  const at = history.findIndex((m) => m.id === summary.coveredUntil);
  return at === -1 ? history : history.slice(at + 1);
}

/**
 * Which messages to fold into the summary now, if any: the unsummarised ones
 * except the last KEEP_RECENT, once they are big enough to be worth it. The
 * kept part always starts with a user message.
 */
export function messagesToFold<T extends Msg>(history: T[], memory: MemoryState): T[] | null {
  if (!memory.enabled) return null;
  const pending = unsummarized(history, memory.summary);
  let split = pending.length - KEEP_RECENT;
  while (split > 0 && pending[split]?.role !== "user") split--;
  if (split <= 0) return null;
  const fold = pending.slice(0, split);
  return tokensOf(fold) >= SUMMARY_TRIGGER_TOKENS ? fold : null;
}

/** The system message: base instructions plus the user's notes and the chat summary. */
export function systemWithMemory(base: string, memory: MemoryState): string {
  if (!memory.enabled) return base;
  const parts = [base];
  if (memory.notes.length > 0) {
    parts.push(`About the user (notes they saved; use when relevant):\n${memory.notes.map((n) => `- ${n.text}`).join("\n")}`);
  }
  if (memory.summary?.text.trim()) {
    parts.push(`Summary of the earlier part of this conversation:\n${memory.summary.text.trim()}`);
  }
  return parts.join("\n\n");
}

export interface MemoryUse {
  notes: number;
  summarized: number;
}

/**
 * What a model is sent: one system message (with memory), then the messages
 * the summary doesn't cover.
 */
export function buildConversation<T extends Msg>(base: string, history: T[], memory: MemoryState): { messages: ChatMessage[]; use: MemoryUse } {
  const recent = memory.enabled ? unsummarized(history, memory.summary) : history;
  // Files from summarised messages stay in full, in the system message, so questions about them still work.
  const pinned = history.slice(0, history.length - recent.length).flatMap((m) => m.files ?? []);
  const hasFiles = history.some((m) => m.files?.length);
  let system = systemWithMemory(base, memory);
  if (hasFiles) system += `\n\n${FILE_RULES}`;
  if (pinned.length) system += `\n\nFiles the user shared earlier in this chat:\n\n${pinned.map(fileBlock).join("\n\n")}`;
  return {
    messages: [{ role: "system", content: system }, ...recent.map((m) => ({ role: m.role, content: withFiles(m.content, m.files) }))],
    use: {
      notes: memory.enabled ? memory.notes.length : 0,
      summarized: memory.enabled && memory.summary ? history.length - recent.length : 0,
    },
  };
}

// ---------- Asking a model to update the memory ----------

const SUMMARY_RULES = `You keep the memory for a chat between a user and an AI assistant.
Update the running summary so it also covers the new messages, and list any new lasting facts about the user.

Summary: under 200 words, plain text. Keep what the assistant needs to continue: the topics covered, key definitions, results or code the assistant gave, what the user is working on, decisions made and open questions. Drop greetings and repetition.

Facts: only lasting things the user said about themselves or their goals: work or field of study, projects, interests, deadlines, level of experience, preferred language or answer style. Short, in the third person ("Works as a web developer"). Never include passwords, API keys, contact details, health, money or anything the user asked to forget. Don't repeat facts already known. Use an empty list when there is nothing new.

Reply with JSON only, exactly: {"summary": "...", "facts": ["..."]}`;

export function buildSummaryRequest(previous: string | undefined, fold: Msg[], knownNotes: MemoryNote[]): ChatMessage[] {
  // Files are kept separately, so the summary only needs to know they were shared.
  const shared = (m: Msg) => (m.files?.length ? ` [shared ${m.files.map((f) => f.name).join(", ")}]` : "");
  const transcript = fold.map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}${shared(m)}`).join("\n\n");
  const parts = [
    previous?.trim() ? `Current summary:\n<summary>\n${previous.trim()}\n</summary>` : "There is no summary yet.",
    knownNotes.length ? `Facts already known:\n${knownNotes.map((n) => `- ${n.text}`).join("\n")}` : "",
    `New messages to add:\n<messages>\n${transcript}\n</messages>`,
  ].filter(Boolean);
  return [
    { role: "system", content: SUMMARY_RULES },
    { role: "user", content: parts.join("\n\n") },
  ];
}

/** Reads the model's JSON, tolerating code fences and text around it. Null if unusable. */
export function parseSummary(output: string): { summary: string; facts: string[] } | null {
  const start = output.indexOf("{");
  const end = output.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    const data = JSON.parse(output.slice(start, end + 1)) as { summary?: unknown; facts?: unknown };
    if (typeof data.summary !== "string" || !data.summary.trim()) return null;
    const facts = Array.isArray(data.facts) ? data.facts.filter((f): f is string => typeof f === "string" && f.trim().length > 0) : [];
    return { summary: data.summary.trim(), facts: facts.map((f) => f.trim()) };
  } catch {
    return null;
  }
}

const normal = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** Things a note must never hold, even if a model suggests it. */
const SECRET = /\b(sk-[a-z0-9]|gsk_|aiza|nvapi-|password|passcode|api key|otp|pin code|credit card|\b\d{12,19}\b)/i;

/** Adds new auto notes: skips duplicates and anything that looks secret, keeps at most MAX_NOTES. */
export function mergeNotes(notes: MemoryNote[], facts: string[], now: number, newId: () => string): MemoryNote[] {
  const seen = new Set(notes.map((n) => normal(n.text)));
  const added: MemoryNote[] = [];
  for (const raw of facts) {
    const text = raw.slice(0, MAX_NOTE_CHARS).trim();
    const key = normal(text);
    if (!key || seen.has(key) || SECRET.test(text)) continue;
    seen.add(key);
    added.push({ id: newId(), text, source: "auto", createdAt: now });
  }
  const all = [...notes, ...added];
  // Over the limit: drop the oldest automatic notes first; the user's own stay.
  while (all.length > MAX_NOTES) {
    const i = all.findIndex((n) => n.source === "auto");
    all.splice(i === -1 ? 0 : i, 1);
  }
  return all;
}
