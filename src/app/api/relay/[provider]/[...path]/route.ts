/**
 * Forwards a chat request to an AI provider and streams the reply back.
 *
 * Stateless on purpose: no logging, no storage. Only signed-in students can use
 * it, and only the 8 provider APIs and their chat / model-list endpoints are
 * allowed (see providers/endpoints.ts), so it can't be used as an open proxy.
 */
import { relayTarget } from "@/lib/relay";
import { currentUser } from "@/lib/server/guard";

// Long replies stream for a while; allow up to 5 minutes.
export const maxDuration = 300;

const REQUEST_HEADERS = ["content-type", "authorization", "x-api-key", "x-goog-api-key", "anthropic-version", "x-title"];
// Only what the adapters read: body type, rate-limit hints. (Not content-encoding:
// fetch already decompressed the body.)
const RESPONSE_HEADERS = /^(content-type|retry-after|x-ratelimit-[\w-]+|anthropic-ratelimit-[\w-]+)$/i;
export const MAX_BODY_BYTES = 8 * 1024 * 1024;

type Context = { params: Promise<{ provider: string; path: string[] }> };

function error(status: number, message: string): Response {
  return Response.json({ error: { message } }, { status, headers: { "cache-control": "no-store" } });
}

async function relay(request: Request, { params }: Context): Promise<Response> {
  const { provider, path } = await params;
  const target = relayTarget(provider, path, new URL(request.url).search);
  if (!target) return error(404, "Not an allowed provider endpoint");
  if (!(await currentUser(request))) return error(401, "Log in to SynqAI to use the relay");

  const headers = new Headers();
  for (const name of REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }

  let body: ArrayBuffer | undefined;
  if (request.method === "POST") {
    if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return error(413, "Request too large");
    body = await request.arrayBuffer();
    if (body.byteLength > MAX_BODY_BYTES) return error(413, "Request too large");
  }

  let upstream: Response;
  try {
    // request.signal: if the student presses Stop, the provider request is cancelled too.
    upstream = await fetch(target, { method: request.method, headers, body, signal: request.signal });
  } catch {
    return error(502, "Could not reach the provider");
  }

  const out = new Headers({ "cache-control": "no-store" });
  upstream.headers.forEach((value, name) => {
    if (RESPONSE_HEADERS.test(name)) out.set(name, value);
  });
  return new Response(upstream.body, { status: upstream.status, headers: out });
}

export const POST = relay;
export const GET = relay;
