/**
 * Database tables.
 *
 * user, session, account, verification and rateLimit are Better Auth's tables
 * (field names follow @better-auth/core's table definitions). user_data is
 * SynqAI's own: one row per user per kind of data (chat, settings, quota…),
 * always looked up by user id, so one user can never load another's rows.
 */
import { bigint, boolean, index, integer, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

const createdAt = () => timestamp("created_at").notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_id_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at"),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
    scope: text("scope"),
    /** A scrypt hash, never the password itself. */
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("account_user_id_idx").on(t.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

export const rateLimit = pgTable("rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

/**
 * Each user's app data, one row per store ("chat", "settings", "keys"…).
 * value is the store's JSON; for "keys" it is encrypted first (lib/server/user-data.ts).
 */
export const userData = pgTable(
  "user_data",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    value: text("value").notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.name] })],
);

/**
 * Crash reports, grouped: one row per kind of error, with a count.
 * Scrubbed before saving (lib/errors/scrub.ts): no keys, emails, chat text or
 * user ids. Capped at 500 rows; rows not seen for 30 days are deleted.
 */
export const errorReport = pgTable(
  "error_report",
  {
    /** A hash of where + name + message with numbers removed. */
    id: text("id").primaryKey(),
    where: text("where").notNull(), // "client" or "server"
    name: text("name").notNull(),
    message: text("message").notNull(),
    stack: text("stack").notNull().default(""),
    path: text("path").notNull().default(""),
    userAgent: text("user_agent").notNull().default(""),
    release: text("release").notNull().default(""),
    count: integer("count").notNull().default(1),
    firstSeen: timestamp("first_seen").notNull().defaultNow(),
    lastSeen: timestamp("last_seen").notNull().defaultNow(),
    lastEmailedAt: timestamp("last_emailed_at"),
  },
  (t) => [index("error_report_last_seen_idx").on(t.lastSeen)],
);
