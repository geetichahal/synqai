/**
 * Server errors: Next.js calls onRequestError when a page, API route or server
 * action throws. They are saved like browser errors (lib/server/error-reports.ts).
 */
import type { Instrumentation } from "next";

export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { recordError } = await import("@/lib/server/error-reports");
  const e = err instanceof Error ? err : new Error(String(err));
  await recordError({
    where: "server",
    name: e.name,
    message: e.message,
    stack: e.stack,
    // The route file (e.g. /api/data/[name]), not the real address, so no ids are kept.
    path: `${request.method} ${context.routePath}`,
  });
};
