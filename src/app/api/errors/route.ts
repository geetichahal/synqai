/**
 * Browsers send crash reports here (lib/client/report-error.ts).
 * No login needed (errors on the log-in page count too), so it is guarded by:
 * this site's own pages only, a small body, and a per-address rate limit.
 */
import { jsonError, sameOrigin } from "@/lib/server/guard";
import { recordError } from "@/lib/server/error-reports";

export const MAX_REPORT_BYTES = 16 * 1024;
const PER_MINUTE = 20;
const hits = new Map<string, { n: number; since: number }>();

function limited(ip: string, now: number): boolean {
  if (hits.size > 5000) for (const [k, v] of hits) if (now - v.since > 60_000) hits.delete(k);
  const h = hits.get(ip);
  if (!h || now - h.since > 60_000) {
    hits.set(ip, { n: 1, since: now });
    return false;
  }
  h.n += 1;
  return h.n > PER_MINUTE;
}

const str = (v: unknown) => (typeof v === "string" ? v : undefined);

export async function POST(request: Request): Promise<Response> {
  if (!sameOrigin(request)) return jsonError(403, "Reports are only accepted from SynqAI's own pages");
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  if (limited(ip, Date.now())) return jsonError(429, "Too many reports");

  const text = await request.text();
  if (text.length > MAX_REPORT_BYTES) return jsonError(413, "Report too large");
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(text);
  } catch {
    return jsonError(400, "Not JSON");
  }
  const message = str(body?.message);
  if (!message) return jsonError(400, "Missing message");

  await recordError({
    where: "client",
    name: str(body.name),
    message,
    stack: str(body.stack),
    path: str(body.path),
    userAgent: request.headers.get("user-agent") ?? "",
  });
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}
