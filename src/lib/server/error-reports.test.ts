/**
 * Error tracking on a real (in-memory) Postgres: grouping, scrubbing, the
 * alert email (once, then at most hourly), the cap, and the /api/errors guards.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const sent: { to: string; subject: string; text: string; html: string }[] = [];
vi.mock("./email", async (orig) => ({
  ...(await orig<typeof import("./email")>()),
  sendEmail: async (e: { to: string; subject: string; text: string; html: string }) => void sent.push(e),
}));

type Mods = {
  reports: typeof import("./error-reports");
  route: typeof import("@/app/api/errors/route");
  db: typeof import("./db");
  schema: typeof import("./db/schema");
};
let m: Mods;

beforeAll(async () => {
  vi.stubEnv("PGLITE_DIR", "memory://");
  vi.stubEnv("ERROR_ALERT_EMAIL", "owner@example.com");
  m = {
    reports: await import("./error-reports"),
    route: await import("@/app/api/errors/route"),
    db: await import("./db"),
    schema: await import("./db/schema"),
  };
  await m.db.getDb();
}, 60_000);

beforeEach(async () => {
  sent.length = 0;
  await (await m.db.getDb()).delete(m.schema.errorReport);
});

async function rows() {
  return (await m.db.getDb()).select().from(m.schema.errorReport);
}

const post = (body: unknown, headers: Record<string, string> = {}) =>
  m.route.POST(
    new Request("http://localhost:3000/api/errors", {
      method: "POST",
      headers: { origin: "http://localhost:3000", host: "localhost:3000", "content-type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

describe("recordError", () => {
  it("saves a scrubbed report: no keys, emails or query strings", async () => {
    const result = await m.reports.recordError({
      where: "client",
      name: "TypeError",
      message: "Groq rejected gsk_abcdefghijklmnopqrstuvwx for asha@example.com",
      stack: "TypeError: boom\n    at https://synqai-nu.vercel.app/chat?c=secret-chat-id:1:2",
      path: "/chat?c=secret-chat-id",
      userAgent: "Mozilla/5.0 Test",
    });
    expect(result).toBe("stored");
    const [r] = await rows();
    expect(r.message).toBe("Groq rejected [key] for [email]");
    expect(r.path).toBe("/chat");
    expect(JSON.stringify(r)).not.toContain("secret-chat-id");
    expect(r.count).toBe(1);
  });

  it("groups the same error, even when the numbers differ", async () => {
    await m.reports.recordError({ where: "server", message: "Timeout after 3000 ms" });
    await m.reports.recordError({ where: "server", message: "Timeout after 5100 ms" });
    await m.reports.recordError({ where: "client", message: "Timeout after 5100 ms" }); // different place, different kind
    const all = await rows();
    expect(all).toHaveLength(2);
    expect(all.find((r) => r.where === "server")?.count).toBe(2);
  });

  it("emails the owner the first time, then not again within the hour", async () => {
    await m.reports.recordError({ where: "server", name: "Error", message: "Database went away" });
    await m.reports.recordError({ where: "server", name: "Error", message: "Database went away" });
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe("owner@example.com");
    expect(sent[0].subject).toContain("Database went away");
    expect(sent[0].text).toContain("on the server");
    expect(sent[0].html).toContain("<pre");

    // An hour later it alerts again, with the running count.
    const db = await m.db.getDb();
    await db.update(m.schema.errorReport).set({ lastEmailedAt: new Date(Date.now() - 61 * 60 * 1000) });
    await m.reports.recordError({ where: "server", name: "Error", message: "Database went away" });
    expect(sent).toHaveLength(2);
    expect(sent[1].text).toContain("3 times");
  });

  it("doesn't email when no alert address is set", async () => {
    vi.stubEnv("ERROR_ALERT_EMAIL", "");
    await m.reports.recordError({ where: "client", message: "Quiet error" });
    vi.stubEnv("ERROR_ALERT_EMAIL", "owner@example.com");
    expect(sent).toHaveLength(0);
    expect(await rows()).toHaveLength(1);
  });

  it("ignores noise such as being offline or pressing Stop", async () => {
    expect(await m.reports.recordError({ where: "client", message: "Failed to fetch" })).toBe("ignored");
    expect(await m.reports.recordError({ where: "client", message: "AbortError: The user aborted a request." })).toBe("ignored");
    expect(await rows()).toHaveLength(0);
  });

  it("stops adding new kinds at the cap, but forgets month-old ones first", async () => {
    const db = await m.db.getDb();
    const old = new Date(Date.now() - 40 * 86_400_000);
    await db.insert(m.schema.errorReport).values(
      Array.from({ length: m.reports.MAX_KINDS }, (_, i) => ({
        id: `seed-${i}`,
        where: "client",
        name: "Error",
        message: `seed ${i}`,
        lastSeen: i < 5 ? old : new Date(),
      })),
    );
    // 5 are a month old, so there's room.
    expect(await m.reports.recordError({ where: "client", message: "New kind A" })).toBe("stored");
    expect(await rows()).toHaveLength(m.reports.MAX_KINDS - 4);
    // Fill the rest, then the next new kind is refused; a known kind still counts.
    for (let i = 0; i < 4; i++) await m.reports.recordError({ where: "client", message: `New kind filler ${"abcd"[i]}` });
    expect(await m.reports.recordError({ where: "client", message: "One kind too many" })).toBe("full");
    expect(await m.reports.recordError({ where: "client", message: "New kind A" })).toBe("stored");
  });
});

describe("POST /api/errors", () => {
  it("accepts a report from SynqAI's own pages", async () => {
    const res = await post({ name: "TypeError", message: "x is undefined", stack: "at a", path: "/dashboard" });
    expect(res.status).toBe(204);
    const [r] = await rows();
    expect(r.where).toBe("client");
    expect(r.path).toBe("/dashboard");
  });

  it("refuses reports from other sites", async () => {
    const res = await post({ message: "spam" }, { origin: "https://evil.example" });
    expect(res.status).toBe(403);
    expect(await rows()).toHaveLength(0);
  });

  it("refuses huge or malformed reports", async () => {
    expect((await post({ message: "x".repeat(m.route.MAX_REPORT_BYTES) })).status).toBe(413);
    expect((await post("not json")).status).toBe(400);
    expect((await post({ stack: "no message" })).status).toBe(400);
  });

  it("rate-limits one address", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 25; i++) statuses.push((await post({ message: `burst ${i}` }, { "x-forwarded-for": "203.0.113.9" })).status);
    expect(statuses.filter((s) => s === 204)).toHaveLength(20);
    expect(statuses.at(-1)).toBe(429);
  });
});

describe("keeping reports for 30 days", () => {
  beforeEach(async () => {
    await (await m.db.getDb()).delete(m.schema.errorReport);
  });

  it("deletes kinds not seen for 30 days whenever any error is recorded", async () => {
    const db = await m.db.getDb();
    await db.insert(m.schema.errorReport).values({ id: "old", where: "client", name: "Error", message: "old one", lastSeen: new Date(Date.now() - 31 * 86_400_000) });
    await db.insert(m.schema.errorReport).values({ id: "recent", where: "client", name: "Error", message: "recent one", lastSeen: new Date() });
    await m.reports.recordError({ where: "client", message: "any error triggers the clean-up" });
    const ids = (await rows()).map((r) => r.id).sort();
    expect(ids).not.toContain("old");
    expect(ids).toContain("recent");
  });
});
