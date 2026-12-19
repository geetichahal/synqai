/**
 * The database. Production: Postgres from DATABASE_URL (e.g. Neon on Vercel).
 * Local development and tests: PGlite, a real Postgres compiled to WebAssembly,
 * so nothing has to be installed. Same schema and migrations either way.
 */
import "server-only";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { drizzle as drizzleLite } from "drizzle-orm/pglite";
import { migrate as migrateLite } from "drizzle-orm/pglite/migrator";
import { Pool } from "pg";
import * as schema from "./schema";

export type Db = ReturnType<typeof drizzlePg<typeof schema>> | ReturnType<typeof drizzleLite<typeof schema>>;

export const MIGRATIONS_FOLDER = "drizzle";

function connect(): { db: Db; ready: Promise<void> } {
  const url = process.env.DATABASE_URL;
  if (url) {
    // Migrations run once at build time (scripts/migrate.mjs), not per request.
    const pool = new Pool({ connectionString: url, max: 5 });
    return { db: drizzlePg(pool, { schema }), ready: Promise.resolve() };
  }
  if (process.env.NODE_ENV === "production" && !process.env.ALLOW_LOCAL_DB) {
    throw new Error("DATABASE_URL is not set. Add a Postgres database (see README → Deploy).");
  }
  // Local file database in .data/ (git-ignored). PGLITE_DIR=memory:// gives a throwaway one.
  const db = drizzleLite(process.env.PGLITE_DIR ?? ".data/pglite", { schema });
  return { db, ready: migrateLite(db, { migrationsFolder: MIGRATIONS_FOLDER }) };
}

// One connection per server process (kept across hot reloads in development).
const g = globalThis as unknown as { __synqaiDb?: { db: Db; ready: Promise<void> } };
const conn = (g.__synqaiDb ??= connect());

export const db = conn.db;
/** Resolves once the local database has its tables. */
export const dbReady = conn.ready;
