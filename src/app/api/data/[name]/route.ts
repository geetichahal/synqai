/**
 * GET: one kind of data, or one saved conversation ("chat:<id>"), as { value }.
 * PUT: save it (the body is that store's JSON).
 * DELETE: remove it. Only the names in lib/sync-names.ts are accepted.
 */
import { currentUser, jsonError, sameOrigin } from "@/lib/server/guard";
import { chatCount, exists, loadOne, remove, save } from "@/lib/server/user-data";
import { isChatName, isSyncName, MAX_CHATS, MAX_VALUE_BYTES, type SyncName } from "@/lib/sync-names";

type Context = { params: Promise<{ name: string }> };

const NO_STORE = { "cache-control": "no-store" };

/**
 * The signed-in user and data name, or the error response to send. Changes
 * must come from SynqAI's own pages; reading only needs the session (the
 * cookie isn't sent cross-site, and other sites can't read the answer).
 */
async function checked(request: Request, { params }: Context, write = true): Promise<Response | { userId: string; name: SyncName }> {
  const { name } = await params;
  if (!isSyncName(name)) return jsonError(404, "Unknown data name");
  if (write && !sameOrigin(request)) return jsonError(403, "Cross-site request refused");
  const user = await currentUser(request);
  if (!user) return jsonError(401, "Not signed in");
  return { userId: user.id, name };
}

export async function GET(request: Request, context: Context) {
  const c = await checked(request, context, false);
  if (c instanceof Response) return c;
  const value = await loadOne(c.userId, c.name);
  if (value === null) return jsonError(404, "Not found");
  return Response.json({ value }, { headers: NO_STORE });
}

export async function PUT(request: Request, context: Context) {
  const c = await checked(request, context);
  if (c instanceof Response) return c;
  if (Number(request.headers.get("content-length") ?? 0) > MAX_VALUE_BYTES) return jsonError(413, "Too large");
  const text = await request.text();
  if (Buffer.byteLength(text) > MAX_VALUE_BYTES) return jsonError(413, "Too large");
  try {
    JSON.parse(text);
  } catch {
    return jsonError(400, "Body must be JSON");
  }
  // A new conversation counts against the limit; saving an existing one never does.
  if (isChatName(c.name) && !(await exists(c.userId, c.name)) && (await chatCount(c.userId)) >= MAX_CHATS) {
    return jsonError(409, `You have ${MAX_CHATS} saved chats. Delete some old ones to start a new one.`);
  }
  await save(c.userId, c.name, text);
  return new Response(null, { status: 204, headers: NO_STORE });
}

export async function DELETE(request: Request, context: Context) {
  const c = await checked(request, context);
  if (c instanceof Response) return c;
  await remove(c.userId, c.name);
  return new Response(null, { status: 204, headers: NO_STORE });
}
