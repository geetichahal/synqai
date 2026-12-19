/**
 * The kinds of data kept per account, shared by the browser stores and the
 * server's /api/data route (which refuses any other name).
 */
export const SYNC_NAMES = [
  "keys",
  "settings",
  "chat",
  "quota",
  "spend",
  "checks",
  "limits",
  "activity",
  "memory",
  "budget-alerts",
  "runs",
] as const;

export type SyncName = (typeof SYNC_NAMES)[number];

export function isSyncName(value: string): value is SyncName {
  return (SYNC_NAMES as readonly string[]).includes(value);
}

/** Vercel functions accept request bodies up to 4.5 MB; stay under it. */
export const MAX_VALUE_BYTES = 4 * 1024 * 1024;
