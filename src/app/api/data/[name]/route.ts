/**
 * PUT: save one kind of data (the body is that store's JSON).
 * DELETE: remove it. Only the names in lib/sync-names.ts are accepted.
 */
import { currentUser, jsonError, sameOrigin } from "@/lib/server/guard";
import { remove, save } from "@/lib/server/user-data";
import { isSyncName, MAX_VALUE_BYTES, type SyncName } from "@/lib/sync-names";

type Context = { params: Promise<{ name: string }> };

/** The signed-in user and data name, or the error response to send. */
async function checked(request: Request, { params }: Context): Promise<Response | { userId: string; name: SyncName }> {
  const { name } = await params;
  if (!isSyncName(name)) return jsonError(404, "Unknown data name");
  if (!sameOrigin(request)) return jsonError(403, "Cross-site request refused");
  const user = await currentUser(request);
  if (!user) return jsonError(401, "Not signed in");
  return { userId: user.id, name };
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
  await save(c.userId, c.name, text);
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}

export async function DELETE(request: Request, context: Context) {
  const c = await checked(request, context);
  if (c instanceof Response) return c;
  await remove(c.userId, c.name);
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}
