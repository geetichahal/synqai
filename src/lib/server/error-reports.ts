/**
 * Error tracking: saves crash reports from browsers and the server, grouped by
 * kind, and emails the owner (ERROR_ALERT_EMAIL) the first time a kind appears,
 * then at most once an hour while it keeps happening.
 *
 * Never throws: a broken error reporter must not break the page that reported.
 */
import "server-only";
import { createHash } from "node:crypto";
import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import { LIMITS, normalizeMessage, scrubPath, scrubText, shouldIgnore } from "@/lib/errors/scrub";
import { getDb } from "./db";
import { errorReport } from "./db/schema";
import { sendEmail } from "./email";

export const MAX_KINDS = 500;
export const KEEP_DAYS = 30;
export const ALERT_EVERY_MS = 60 * 60 * 1000;

export interface ErrorInput {
  where: "client" | "server";
  name?: string;
  message: string;
  stack?: string;
  path?: string;
  userAgent?: string;
}

export type RecordResult = "stored" | "ignored" | "full" | "failed";

/** Which deploy the error came from (the commit on Vercel), so a fix can be checked. */
function release(): string {
  return (process.env.VERCEL_GIT_COMMIT_SHA ?? "").slice(0, 7);
}

export function fingerprint(where: string, name: string, message: string): string {
  return createHash("sha256")
    .update(`${where}|${name}|${normalizeMessage(message)}`)
    .digest("hex")
    .slice(0, 20);
}

export async function recordError(input: ErrorInput): Promise<RecordResult> {
  try {
    const name = scrubText(input.name || "Error", LIMITS.name);
    const message = scrubText(input.message, LIMITS.message);
    const stack = scrubText(input.stack, LIMITS.stack);
    if (shouldIgnore({ message, stack })) return "ignored";

    const row = {
      id: fingerprint(input.where, name, message),
      where: input.where,
      name,
      message,
      stack,
      path: scrubPath(input.path),
      userAgent: scrubText(input.userAgent, LIMITS.userAgent),
      release: release(),
    };
    const db = await getDb();
    const now = new Date();

    // Forget kinds that haven't happened for a month (the privacy page promises this).
    await db.delete(errorReport).where(lt(errorReport.lastSeen, new Date(now.getTime() - KEEP_DAYS * 86_400_000)));
    const existing = await db.select({ id: errorReport.id }).from(errorReport).where(eq(errorReport.id, row.id));
    if (existing.length === 0) {
      // A new kind: refuse it if the table is full.
      const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(errorReport);
      if (n >= MAX_KINDS) return "full";
    }

    await db
      .insert(errorReport)
      .values({ ...row, firstSeen: now, lastSeen: now })
      .onConflictDoUpdate({
        target: errorReport.id,
        set: {
          count: sql`${errorReport.count} + 1`,
          lastSeen: now,
          stack: row.stack,
          path: row.path,
          userAgent: row.userAgent,
          release: row.release,
        },
      });

    await maybeAlert(row.id, now);
    return "stored";
  } catch (e) {
    console.error("[errors] could not record an error report:", e instanceof Error ? e.message : e);
    return "failed";
  }
}

/** Claims the alert in one update, so two reports at once can't both send an email. */
async function maybeAlert(id: string, now: Date): Promise<void> {
  const to = process.env.ERROR_ALERT_EMAIL;
  if (!to) return;
  const db = await getDb();
  const claimed = await db
    .update(errorReport)
    .set({ lastEmailedAt: now })
    .where(and(eq(errorReport.id, id), or(isNull(errorReport.lastEmailedAt), lt(errorReport.lastEmailedAt, new Date(now.getTime() - ALERT_EVERY_MS)))))
    .returning();
  const r = claimed[0];
  if (!r) return;
  const firstFrames = r.stack.split("\n").slice(0, 6).join("\n");
  const text = [
    r.count === 1 ? "A new kind of error just happened." : `This error has now happened ${r.count} times.`,
    "",
    `Where:   ${r.where === "client" ? "in a browser" : "on the server"}${r.path ? ` · ${r.path}` : ""}`,
    `Error:   ${r.name}: ${r.message}`,
    `First:   ${r.firstSeen.toISOString()}`,
    `Deploy:  ${r.release || "unknown"}`,
    r.userAgent ? `Browser: ${r.userAgent}` : "",
    "",
    firstFrames,
    "",
    "You'll get at most one email an hour about this error. See them all with: npm run errors",
  ]
    .filter((l, i, a) => l !== "" || a[i - 1] !== "")
    .join("\n");
  try {
    await sendEmail({
      to,
      subject: `SynqAI error (${r.where}): ${r.message.slice(0, 80)}`,
      text,
      html: `<pre style="font: 13px/1.5 ui-monospace, Menlo, monospace; white-space: pre-wrap">${escapeHtml(text)}</pre>`,
    });
  } catch (e) {
    console.error("[errors] could not send the alert email:", e instanceof Error ? e.message : e);
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
