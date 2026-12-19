/**
 * Integration tests: the real auth and data routes on a real (in-memory) Postgres.
 * Covers sign-up, email verification, log-in, log-out, password reset, account
 * deletion, encryption at rest, and that one student can never reach another's data.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";

const BASE = "http://localhost:3000";
const sent: { to: string; subject: string; text: string }[] = [];

vi.mock("./email", async (orig) => ({
  ...(await orig<typeof import("./email")>()),
  sendEmail: async (e: { to: string; subject: string; text: string }) => void sent.push(e),
}));

type Routes = {
  auth: typeof import("@/app/api/auth/[...all]/route");
  data: typeof import("@/app/api/data/route");
  item: typeof import("@/app/api/data/[name]/route");
  relay: typeof import("@/app/api/relay/[provider]/[...path]/route");
  db: typeof import("./db");
  schema: typeof import("./db/schema");
};
let r: Routes;

beforeAll(async () => {
  vi.stubEnv("PGLITE_DIR", "memory://");
  vi.stubEnv("BETTER_AUTH_URL", BASE);
  r = {
    auth: await import("@/app/api/auth/[...all]/route"),
    data: await import("@/app/api/data/route"),
    item: await import("@/app/api/data/[name]/route"),
    relay: await import("@/app/api/relay/[provider]/[...path]/route"),
    db: await import("./db"),
    schema: await import("./db/schema"),
  };
  await r.db.getDb();
}, 60_000);

/** A browser: keeps cookies between requests and always sends this site's Origin. */
function client(ip: string) {
  const jar = new Map<string, string>();
  const headers = (extra: Record<string, string> = {}) => {
    const h = new Headers({ origin: BASE, "x-forwarded-for": ip, ...extra });
    if (jar.size) h.set("cookie", [...jar].map(([k, v]) => `${k}=${v}`).join("; "));
    return h;
  };
  const keep = (res: Response) => {
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(";");
      const i = pair.indexOf("=");
      const [k, v] = [pair.slice(0, i), pair.slice(i + 1)];
      if (v === "" || /max-age=0/i.test(c)) jar.delete(k);
      else jar.set(k, v);
    }
    return res;
  };
  return {
    jar,
    auth: async (path: string, body?: unknown) => {
      const url = `${BASE}/api/auth${path}`;
      const res = body === undefined
        ? await r.auth.GET(new Request(url, { headers: headers(), redirect: "manual" }))
        : await r.auth.POST(new Request(url, { method: "POST", headers: headers({ "content-type": "application/json" }), body: JSON.stringify(body) }));
      return keep(res);
    },
    getData: () => r.data.GET(new Request(`${BASE}/api/data`, { headers: headers() })),
    getAll: () => r.data.GET(new Request(`${BASE}/api/data?all=1`, { headers: headers() })),
    getOne: (name: string, extra: Record<string, string> = {}) =>
      r.item.GET(new Request(`${BASE}/api/data/${name}`, { headers: headers(extra) }), { params: Promise.resolve({ name }) }),
    del: (name: string) =>
      r.item.DELETE(new Request(`${BASE}/api/data/${name}`, { method: "DELETE", headers: headers() }), { params: Promise.resolve({ name }) }),
    eraseData: () => r.data.DELETE(new Request(`${BASE}/api/data`, { method: "DELETE", headers: headers() })),
    relay: (provider: string, path: string[]) =>
      r.relay.POST(
        new Request(`${BASE}/api/relay/${provider}/${path.join("/")}`, { method: "POST", headers: headers({ "content-type": "application/json", authorization: "Bearer fake" }), body: "{}" }),
        { params: Promise.resolve({ provider, path }) },
      ),
    put: (name: string, value: unknown, extra: Record<string, string> = {}) =>
      r.item.PUT(
        new Request(`${BASE}/api/data/${name}`, { method: "PUT", headers: headers({ "content-type": "application/json", ...extra }), body: typeof value === "string" ? value : JSON.stringify(value) }),
        { params: Promise.resolve({ name }) },
      ),
  };
}

/** GET /api/data answers { user: null } when signed out. */
const signedOut = async (c: { getData: () => Promise<Response> }) => {
  const res = await c.getData();
  return res.status === 200 && (await res.json()).user === null;
};

const flush = () => new Promise((res) => setTimeout(res, 50));
const lastLinkTo = (email: string) => {
  const mail = sent.filter((m) => m.to === email).at(-1);
  return mail?.text.match(/https?:\/\/\S+/)?.[0] ?? null;
};

async function verifiedUser(email: string, ip: string, password = "correct horse 42") {
  const c = client(ip);
  const res = await c.auth("/sign-up/email", { name: "Asha", email, password });
  expect(res.status).toBe(200);
  await flush();
  const link = lastLinkTo(email);
  expect(link).toBeTruthy();
  const url = new URL(link!);
  const v = await c.auth(url.pathname.replace("/api/auth", "") + url.search);
  expect([200, 302]).toContain(v.status);
  return c;
}

describe("accounts", () => {
  it("signs up, needs the email confirmed, then logs in", async () => {
    const c = client("10.0.0.1");
    const res = await c.auth("/sign-up/email", { name: "Ravi", email: "ravi@example.com", password: "long enough pw" });
    expect(res.status).toBe(200);
    await flush();
    expect(sent.at(-1)?.subject).toMatch(/Confirm your email/);
    expect(await signedOut(c)).toBe(true);

    const blocked = await c.auth("/sign-in/email", { email: "ravi@example.com", password: "long enough pw" });
    expect(blocked.status).toBe(403);

    const link = new URL(lastLinkTo("ravi@example.com")!);
    const v = await c.auth(link.pathname.replace("/api/auth", "") + link.search);
    expect([200, 302]).toContain(v.status);
    const data = await c.getData();
    expect(data.status).toBe(200);
    expect((await data.json()).user.email).toBe("ravi@example.com");
  });

  it("rejects short passwords, bad emails and a wrong password", async () => {
    const c = client("10.0.0.2");
    expect((await c.auth("/sign-up/email", { name: "X", email: "x@example.com", password: "short" })).status).toBe(400);
    expect((await c.auth("/sign-up/email", { name: "X", email: "not-an-email", password: "long enough pw" })).status).toBe(400);
    await verifiedUser("wrongpw@example.com", "10.0.0.3");
    const d = client("10.0.0.4");
    expect((await d.auth("/sign-in/email", { email: "wrongpw@example.com", password: "not the password" })).status).toBe(401);
    expect(await signedOut(d)).toBe(true);
  });

  it("never stores the password itself", async () => {
    await verifiedUser("hash@example.com", "10.0.0.5", "my secret phrase 9");
    const rows = await (await r.db.getDb()).select().from(r.schema.account);
    expect(rows.every((a) => !a.password?.includes("my secret phrase 9"))).toBe(true);
  });

  it("logs out", async () => {
    const c = await verifiedUser("logout@example.com", "10.0.0.6");
    expect((await c.getData()).status).toBe(200);
    expect((await c.auth("/sign-out", {})).status).toBe(200);
    expect(await signedOut(c)).toBe(true);
  });

  it("resets a forgotten password with the emailed link, once, and signs out other devices", async () => {
    const other = await verifiedUser("reset@example.com", "10.0.0.7", "old password 1");
    const c = client("10.0.0.8");
    const req = await c.auth("/request-password-reset", { email: "reset@example.com", redirectTo: `${BASE}/reset-password` });
    expect(req.status).toBe(200);
    await flush();
    expect(sent.at(-1)?.subject).toMatch(/Reset your SynqAI password/);
    const link = new URL(lastLinkTo("reset@example.com")!);
    const landing = await c.auth(link.pathname.replace("/api/auth", "") + link.search);
    const token = new URL(landing.headers.get("location")!, BASE).searchParams.get("token");
    expect(token).toBeTruthy();

    expect((await c.auth("/reset-password", { newPassword: "new password 2", token })).status).toBe(200);
    expect((await c.auth("/reset-password", { newPassword: "another one 3", token })).status).toBe(400);
    expect(await signedOut(other)).toBe(true);
    expect((await c.auth("/sign-in/email", { email: "reset@example.com", password: "old password 1" })).status).toBe(401);
    expect((await c.auth("/sign-in/email", { email: "reset@example.com", password: "new password 2" })).status).toBe(200);
  });

  it("answers a reset request for an unknown email the same way (no account guessing)", async () => {
    const before = sent.length;
    const res = await client("10.0.0.9").auth("/request-password-reset", { email: "nobody@example.com", redirectTo: `${BASE}/reset-password` });
    expect(res.status).toBe(200);
    await flush();
    expect(sent.length).toBe(before);
  });

  it("rate-limits repeated log-in attempts", async () => {
    const c = client("10.0.0.10");
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) statuses.push((await c.auth("/sign-in/email", { email: "ravi@example.com", password: "guess " + i })).status);
    expect(statuses.slice(0, 5).every((s) => s === 401)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
  });
});

describe("each student's data", () => {
  it("is saved, read back, and kept apart from other students", async () => {
    const a = await verifiedUser("a@example.com", "10.1.0.1");
    const b = await verifiedUser("b@example.com", "10.1.0.2");
    expect((await a.put("chat", [{ id: "1", role: "user", content: "osmosis notes" }])).status).toBe(204);
    expect((await a.put("keys", { groq: "gsk_SECRET_A" })).status).toBe(204);
    expect((await b.put("chat", [{ id: "9", role: "user", content: "b's question" }])).status).toBe(204);

    const aData = (await (await a.getData()).json()).data;
    const bData = (await (await b.getData()).json()).data;
    expect(JSON.parse(aData.chat)[0].content).toBe("osmosis notes");
    expect(JSON.parse(aData.keys).groq).toBe("gsk_SECRET_A");
    expect(JSON.stringify(bData)).not.toContain("osmosis");
    expect(bData.keys).toBeUndefined();
  });

  it("is encrypted at rest and bound to its owner", async () => {
    const rows = await (await r.db.getDb()).select().from(r.schema.userData);
    const disk = JSON.stringify(rows);
    expect(disk).not.toContain("gsk_SECRET_A");
    expect(disk).not.toContain("osmosis");

    // Copying a's encrypted chat into b's row must not make it readable as b's.
    const { userData } = r.schema;
    const { eq, and } = await import("drizzle-orm");
    const users = await (await r.db.getDb()).select().from(r.schema.user);
    const aId = users.find((u) => u.email === "a@example.com")!.id;
    const bId = users.find((u) => u.email === "b@example.com")!.id;
    const [aChat] = await (await r.db.getDb()).select().from(userData).where(and(eq(userData.userId, aId), eq(userData.name, "chat")));
    await (await r.db.getDb()).update(userData).set({ value: aChat.value }).where(and(eq(userData.userId, bId), eq(userData.name, "chat")));
    const { loadAll } = await import("./user-data");
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await loadAll(bId)).chat).toBeUndefined();
    spy.mockRestore();
  });

  it("refuses unknown names, non-JSON, cross-site writes and signed-out writes", async () => {
    const a = await verifiedUser("c@example.com", "10.1.0.3");
    expect((await a.put("passwords", {})).status).toBe(404);
    expect((await a.put("chat", "{not json")).status).toBe(400);
    expect((await a.put("chat", [], { origin: "https://evil.example" })).status).toBe(403);
    expect((await client("10.1.0.4").put("chat", [])).status).toBe(401);
  });

  it("is erased on request, and removed with the account", async () => {
    const a = await verifiedUser("d@example.com", "10.1.0.5", "delete me please");
    await a.put("chat", [{ id: "1" }]);
    expect((await a.eraseData()).status).toBe(204);
    expect((await (await a.getData()).json()).data).toEqual({});

    await a.put("chat", [{ id: "2" }]);
    expect((await a.auth("/delete-user", { password: "delete me please" })).status).toBe(200);
    expect(await signedOut(a)).toBe(true);
    const { eq } = await import("drizzle-orm");
    const left = await (await r.db.getDb()).select().from(r.schema.user).where(eq(r.schema.user.email, "d@example.com"));
    expect(left).toHaveLength(0);
  });
});

describe("saved conversations (chat history)", () => {
  const chatId = "3f1c2a9e-1111-4a5b-9c3d-000000000001";
  const doc = (text: string) => ({ messages: [{ id: "m1", role: "user", content: text, createdAt: 1 }], summary: null });

  it("saves each chat as its own row, left out of the start-up load", async () => {
    const a = await verifiedUser("hist-a@example.com", "10.3.0.1");
    expect((await a.put(`chat:${chatId}`, doc("photosynthesis revision"))).status).toBe(204);
    expect((await a.put("chats", { list: [{ id: chatId, title: "Photosynthesis", createdAt: 1, updatedAt: 1 }], current: chatId })).status).toBe(204);

    const start = (await (await a.getData()).json()).data;
    expect(Object.keys(start)).toContain("chats");
    expect(Object.keys(start).some((k) => k.startsWith("chat:"))).toBe(false);

    const one = await a.getOne(`chat:${chatId}`);
    expect(one.status).toBe(200);
    expect(JSON.parse((await one.json()).value).messages[0].content).toBe("photosynthesis revision");

    const all = (await (await a.getAll()).json()).data;
    expect(JSON.parse(all[`chat:${chatId}`]).messages[0].content).toBe("photosynthesis revision");
  });

  it("can be read without an Origin header (plain page load), but only by its owner", async () => {
    const a = client("10.3.0.1");
    // a fresh client has no session
    expect((await a.getOne(`chat:${chatId}`)).status).toBe(401);
    const b = await verifiedUser("hist-b@example.com", "10.3.0.2");
    expect((await b.getOne(`chat:${chatId}`)).status).toBe(404);
    expect(JSON.stringify((await (await b.getAll()).json()).data)).not.toContain("photosynthesis");
  });

  it("refuses bad chat names and cross-site writes, and deletes one chat", async () => {
    const a = await verifiedUser("hist-c@example.com", "10.3.0.3");
    for (const bad of ["chat:x", "chat:../../etc", "chat:", "chat:has space"]) {
      expect((await a.put(bad, doc("x"))).status).toBe(404);
    }
    expect((await a.put(`chat:${chatId}`, doc("x"), { origin: "https://evil.example" })).status).toBe(403);
    expect((await a.put(`chat:${chatId}`, doc("keep"))).status).toBe(204);
    expect((await a.del(`chat:${chatId}`)).status).toBe(204);
    expect((await a.getOne(`chat:${chatId}`)).status).toBe(404);
  });

  it("allows 500 saved chats; then only existing ones can be saved until one is deleted", async () => {
    const a = await verifiedUser("hist-d@example.com", "10.3.0.4");
    const { save } = await import("./user-data");
    const { MAX_CHATS } = await import("../sync-names");
    const users = await (await r.db.getDb()).select().from(r.schema.user);
    const id = users.find((u) => u.email === "hist-d@example.com")!.id;
    const name = (i: number) => `chat:00000000-0000-4000-8000-${String(i).padStart(12, "0")}` as const;
    for (let i = 0; i < MAX_CHATS; i++) await save(id, name(i), JSON.stringify(doc(`chat ${i}`)));

    const over = await a.put(name(MAX_CHATS), doc("one too many"));
    expect(over.status).toBe(409);
    expect((await over.json()).error.message).toMatch(/500 saved chats/);
    expect((await a.put(name(7), doc("still editable"))).status).toBe(204);
    expect((await a.del(name(0))).status).toBe(204);
    expect((await a.put(name(MAX_CHATS), doc("fits now"))).status).toBe(204);
  }, 60_000);
});

describe("the AI relay", () => {
  it("is only for signed-in students, and only for allowed provider addresses", async () => {
    const out = client("10.2.0.1");
    expect((await out.relay("groq", ["chat", "completions"])).status).toBe(401);
    const a = await verifiedUser("relay@example.com", "10.2.0.2");
    expect((await a.relay("groq", ["files"])).status).toBe(404);
    expect((await a.relay("example", ["chat", "completions"])).status).toBe(404);
    expect((await a.relay("groq", ["..", "..", "admin"])).status).toBe(404);
  });
});
