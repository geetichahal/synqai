/** Shared checks for the account API routes. */
import "server-only";
import { auth } from "./auth";
import { dbReady } from "./db";

export function jsonError(status: number, message: string): Response {
  return Response.json({ error: { message } }, { status, headers: { "cache-control": "no-store" } });
}

/** The signed-in, verified user, or null. The id always comes from the session cookie. */
export async function currentUser(request: Request) {
  await dbReady;
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session || !session.user.emailVerified) return null;
  return session.user;
}

/**
 * Changes must come from this site's own pages. Browsers send Origin on
 * PUT/DELETE; a request from another site (or with no Origin) is refused.
 */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? new URL(request.url).host;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
