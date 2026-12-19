/**
 * The kinds of data kept per account, shared by the browser stores and the
 * server's /api/data route (which refuses any other name).
 *
 * Each saved conversation is its own row, named "chat:<id>", so opening the
 * app doesn't download every chat ever written: the list ("chats") comes with
 * the rest, and a conversation is fetched when it's opened.
 */
export const SYNC_NAMES = [
  "keys",
  "settings",
  /** The single chat from before chat history; moved into a saved conversation on first load. */
  "chat",
  /** The list of saved conversations (titles, dates, pins) and which one is open. */
  "chats",
  "quota",
  "spend",
  "checks",
  "limits",
  "activity",
  "memory",
  "budget-alerts",
  "runs",
] as const;

export type ChatName = `chat:${string}`;
export type SyncName = (typeof SYNC_NAMES)[number] | ChatName;

const CHAT_NAME = /^chat:[A-Za-z0-9-]{8,64}$/;

/** "chat:<id>": one saved conversation. */
export function isChatName(value: string): value is ChatName {
  return CHAT_NAME.test(value);
}

export function isSyncName(value: string): value is SyncName {
  return (SYNC_NAMES as readonly string[]).includes(value) || isChatName(value);
}

/** Saved conversations per account; past this, an old one has to be deleted first. */
export const MAX_CHATS = 500;

/** Vercel functions accept request bodies up to 4.5 MB; stay under it. */
export const MAX_VALUE_BYTES = 4 * 1024 * 1024;
