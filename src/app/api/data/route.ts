/**
 * GET: the signed-in student's account and their data ({ user: null } when signed out).
 *      Saved conversations are fetched one at a time (/api/data/chat:<id>);
 *      ?all=1 includes them all, for "Download my data".
 * DELETE: erase all their data (the account stays).
 */
import { currentUser, jsonError, sameOrigin } from "@/lib/server/guard";
import { loadAll, removeAll } from "@/lib/server/user-data";

const NO_STORE = { "cache-control": "no-store" };

export async function GET(request: Request) {
  const withChats = new URL(request.url).searchParams.get("all") === "1";
  const user = await currentUser(request);
  // Signed out is a normal answer here (the app asks on every start), not an error.
  if (!user) return Response.json({ user: null }, { headers: NO_STORE });
  const data = await loadAll(user.id, { withChats });
  return Response.json({ user: { id: user.id, name: user.name, email: user.email }, data }, { headers: NO_STORE });
}

export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return jsonError(403, "Cross-site request refused");
  const user = await currentUser(request);
  if (!user) return jsonError(401, "Not signed in");
  await removeAll(user.id);
  return new Response(null, { status: 204, headers: NO_STORE });
}
