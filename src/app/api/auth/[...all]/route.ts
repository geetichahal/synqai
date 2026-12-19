/** Sign-up, log-in, email verification, password reset, log-out (Better Auth). */
import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/server/auth";
import { dbReady } from "@/lib/server/db";

const handler = toNextJsHandler(auth);

export async function GET(request: Request) {
  await dbReady;
  return handler.GET(request);
}

export async function POST(request: Request) {
  await dbReady;
  return handler.POST(request);
}
