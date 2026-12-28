// Lists SynqAI's saved error reports, newest first.
//
//   npx vercel env pull .env.local     (once: copies DATABASE_URL from Vercel; .env* is git-ignored)
//   npm run errors                     (list)
//   npm run errors -- --clear          (delete them all, e.g. after a fix is deployed)
//
// Never prints the database address.
import pg from "pg";

if (!process.env.DATABASE_URL) {
  console.log("DATABASE_URL isn't set. Run `npx vercel env pull .env.local` first, then `npm run errors` again.");
  process.exit(1);
}
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
try {
  if (process.argv.includes("--clear")) {
    const { rowCount } = await pool.query("DELETE FROM error_report");
    console.log(`Deleted ${rowCount} error report${rowCount === 1 ? "" : "s"}.`);
  } else {
    const { rows } = await pool.query(
      `SELECT "where", name, message, path, count, release, user_agent, first_seen, last_seen, split_part(stack, E'\\n', 2) AS frame
         FROM error_report ORDER BY last_seen DESC LIMIT 50`,
    );
    if (rows.length === 0) console.log("No errors recorded. 🎉");
    const ago = (d) => {
      const m = Math.round((Date.now() - new Date(d).getTime()) / 60000);
      return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
    };
    for (const r of rows) {
      console.log(`\n${r.count}× ${r.name}: ${r.message}`);
      console.log(`   ${r.where === "client" ? "browser" : "server"}${r.path ? ` · ${r.path}` : ""} · last ${ago(r.last_seen)} · first ${ago(r.first_seen)}${r.release ? ` · deploy ${r.release}` : ""}`);
      if (r.frame?.trim()) console.log(`   ${r.frame.trim()}`);
      if (r.user_agent) console.log(`   ${r.user_agent.slice(0, 110)}`);
    }
  }
} finally {
  await pool.end();
}
