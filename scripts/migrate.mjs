// Applies database migrations (drizzle/) to DATABASE_URL. Runs before `next build`,
// so each Vercel deploy updates the tables first. Without DATABASE_URL it does nothing
// (local development uses PGlite, which migrates itself).
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

if (!process.env.DATABASE_URL) {
  console.log("[migrate] DATABASE_URL not set; skipping (local PGlite migrates on start).");
  process.exit(0);
}
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
try {
  await migrate(drizzle(pool), { migrationsFolder: "drizzle" });
  console.log("[migrate] database is up to date.");
} finally {
  await pool.end();
}
