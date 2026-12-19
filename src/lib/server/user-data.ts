/**
 * Reading and writing a student's data. Every query is scoped by the signed-in
 * user's id, which comes from the session, never from the request.
 *
 * Values are encrypted at rest (AES-256-GCM, key from DATA_ENCRYPTION_KEY), with
 * the user id and data name as associated data: a copied database is unreadable
 * without the key, and one student's row can't be pasted into another's.
 */
import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { and, count, eq, like, notLike } from "drizzle-orm";
import { isSyncName, type SyncName } from "../sync-names";
import { getDb } from "./db";
import { userData } from "./db/schema";

const PREFIX = "enc1:";

let cachedKey: Buffer | null = null;

function dataKey(): Buffer {
  if (cachedKey) return cachedKey;
  const raw = process.env.DATA_ENCRYPTION_KEY;
  if (raw) {
    const key = Buffer.from(raw, "base64");
    if (key.length !== 32) throw new Error("DATA_ENCRYPTION_KEY must be 32 bytes, base64 (openssl rand -base64 32).");
    cachedKey = key;
  } else if (process.env.NODE_ENV !== "production" || process.env.ALLOW_LOCAL_DB) {
    cachedKey = createHash("sha256").update("synqai-dev-only-data-key").digest();
  } else {
    throw new Error("DATA_ENCRYPTION_KEY is not set (openssl rand -base64 32).");
  }
  return cachedKey;
}

export function encryptValue(userId: string, name: string, plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", dataKey(), iv);
  cipher.setAAD(Buffer.from(`${userId}\0${name}`));
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}

export function decryptValue(userId: string, name: string, stored: string): string {
  if (!stored.startsWith(PREFIX)) throw new Error("Unknown data format");
  const buf = Buffer.from(stored.slice(PREFIX.length), "base64");
  const decipher = createDecipheriv("aes-256-gcm", dataKey(), buf.subarray(0, 12));
  decipher.setAAD(Buffer.from(`${userId}\0${name}`));
  decipher.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString("utf8");
}

/**
 * A student's data, by name, as the JSON text each store saved. Saved
 * conversations ("chat:<id>") are left out unless asked for: the app fetches
 * one when it's opened, and only the full download needs them all.
 */
export async function loadAll(userId: string, { withChats = false } = {}): Promise<Record<string, string>> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(userData)
    .where(withChats ? eq(userData.userId, userId) : and(eq(userData.userId, userId), notLike(userData.name, "chat:%")));
  const out: Record<string, string> = {};
  for (const row of rows) {
    if (!isSyncName(row.name)) continue;
    try {
      out[row.name] = decryptValue(userId, row.name, row.value);
    } catch (e) {
      // A damaged row is skipped (and reported), rather than breaking the whole account.
      console.error(`[data] could not read ${row.name}:`, e instanceof Error ? e.message : e);
    }
  }
  return out;
}

/** One kind of data (or one saved conversation), or null if there is none. */
export async function loadOne(userId: string, name: SyncName): Promise<string | null> {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(userData)
    .where(and(eq(userData.userId, userId), eq(userData.name, name)))
    .limit(1);
  return row ? decryptValue(userId, name, row.value) : null;
}

/** How many saved conversations the student has. */
export async function chatCount(userId: string): Promise<number> {
  const db = await getDb();
  const [row] = await db
    .select({ n: count() })
    .from(userData)
    .where(and(eq(userData.userId, userId), like(userData.name, "chat:%")));
  return Number(row?.n ?? 0);
}

/** Whether the student already has this row. */
export async function exists(userId: string, name: SyncName): Promise<boolean> {
  const db = await getDb();
  const [row] = await db
    .select({ name: userData.name })
    .from(userData)
    .where(and(eq(userData.userId, userId), eq(userData.name, name)))
    .limit(1);
  return Boolean(row);
}

export async function save(userId: string, name: SyncName, json: string): Promise<void> {
  const db = await getDb();
  const value = encryptValue(userId, name, json);
  await db
    .insert(userData)
    .values({ userId, name, value })
    .onConflictDoUpdate({ target: [userData.userId, userData.name], set: { value, updatedAt: new Date() } });
}

export async function remove(userId: string, name: SyncName): Promise<void> {
  const db = await getDb();
  await db.delete(userData).where(and(eq(userData.userId, userId), eq(userData.name, name)));
}

export async function removeAll(userId: string): Promise<void> {
  const db = await getDb();
  await db.delete(userData).where(eq(userData.userId, userId));
}
