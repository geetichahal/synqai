import { afterEach, describe, expect, it, vi } from "vitest";
import { GET, MAX_BODY_BYTES, POST } from "@/app/api/relay/[provider]/[...path]/route";
import { relayTarget, toRelayUrl } from "./relay";

// The relay checks the login first; these tests are about forwarding, so a student is signed in
// (the real login check is covered in lib/server/accounts.test.ts).
const session = vi.hoisted(() => ({ user: { id: "u1" } as { id: string } | null }));
vi.mock("@/lib/server/guard", () => ({ currentUser: async () => session.user }));

describe("toRelayUrl", () => {
  it("maps provider URLs to the relay, keeping the query", () => {
    expect(toRelayUrl("https://api.groq.com/openai/v1/chat/completions")).toBe("/api/relay/groq/chat/completions");
    expect(
      toRelayUrl("https://generativelanguage.googleapis.com/v1beta/models/gemini-x:streamGenerateContent?alt=sse"),
    ).toBe("/api/relay/gemini/models/gemini-x:streamGenerateContent?alt=sse");
    expect(toRelayUrl("https://api.anthropic.com/v1/messages")).toBe("/api/relay/anthropic/messages");
  });

  it("leaves other URLs alone", () => {
    expect(toRelayUrl("https://example.com/v1/chat/completions")).toBeNull();
    expect(toRelayUrl("https://api.groq.com.evil.com/openai/v1/chat/completions")).toBeNull();
  });
});

describe("relayTarget", () => {
  it("allows chat and model-list endpoints", () => {
    expect(relayTarget("groq", ["chat", "completions"], "")).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect(relayTarget("gemini", ["models", "gemini-x:streamGenerateContent"], "?alt=sse")).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-x:streamGenerateContent?alt=sse",
    );
    expect(relayTarget("anthropic", ["models"], "")).toBe("https://api.anthropic.com/v1/models");
  });

  it("refuses unknown providers and other endpoints", () => {
    expect(relayTarget("evil", ["chat", "completions"], "")).toBeNull();
    expect(relayTarget("toString", ["chat", "completions"], "")).toBeNull();
    expect(relayTarget("openai", ["files"], "")).toBeNull();
    expect(relayTarget("openai", ["..", "..", "admin"], "")).toBeNull();
    expect(relayTarget("anthropic", ["chat", "completions"], "")).toBeNull();
  });
});

describe("relay route", () => {
  afterEach(() => vi.unstubAllGlobals());

  const ctx = (provider: string, ...path: string[]) => ({ params: Promise.resolve({ provider, path }) });

  it("refuses a signed-out visitor before contacting any provider", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    session.user = null;
    const res = await POST(new Request("http://x/api/relay/groq/chat/completions", { method: "POST", body: "{}" }), ctx("groq", "chat", "completions"));
    session.user = { id: "u1" };
    expect(res.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("forwards the request with only the needed headers, and streams the reply back", async () => {
    const upstream = vi.fn<typeof fetch>(async () =>
      new Response("data: hi\n\n", {
        status: 200,
        headers: {
          "content-type": "text/event-stream",
          "x-ratelimit-remaining-requests": "9",
          "set-cookie": "tracking=1",
          "content-encoding": "gzip",
        },
      }),
    );
    vi.stubGlobal("fetch", upstream);

    const req = new Request("http://localhost/api/relay/groq/chat/completions", {
      method: "POST",
      headers: { authorization: "Bearer k", "content-type": "application/json", cookie: "session=secret" },
      body: '{"model":"m"}',
    });
    const res = await POST(req, ctx("groq", "chat", "completions"));

    const [url, init] = upstream.mock.calls[0];
    expect(url).toBe("https://api.groq.com/openai/v1/chat/completions");
    const sent = init!.headers as Headers;
    expect(sent.get("authorization")).toBe("Bearer k");
    expect(sent.get("cookie")).toBeNull();

    expect(res.status).toBe(200);
    expect(await res.text()).toBe("data: hi\n\n");
    expect(res.headers.get("x-ratelimit-remaining-requests")).toBe("9");
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(res.headers.get("content-encoding")).toBeNull();
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("passes provider errors through with their status", async () => {
    vi.stubGlobal("fetch", async () => new Response("slow down", { status: 429, headers: { "retry-after": "7" } }));
    const req = new Request("http://localhost/api/relay/groq/chat/completions", { method: "POST", body: "{}" });
    const res = await POST(req, ctx("groq", "chat", "completions"));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("7");
  });

  it("refuses endpoints that aren't allowed, without calling out", async () => {
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);
    const res = await GET(new Request("http://localhost/api/relay/openai/files"), ctx("openai", "files"));
    expect(res.status).toBe(404);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("refuses bodies that are too large", async () => {
    vi.stubGlobal("fetch", vi.fn());
    const req = new Request("http://localhost/api/relay/groq/chat/completions", {
      method: "POST",
      body: "x".repeat(MAX_BODY_BYTES + 1),
    });
    expect((await POST(req, ctx("groq", "chat", "completions"))).status).toBe(413);
  });

  it("returns 502 when the provider can't be reached", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("fetch failed");
    });
    const req = new Request("http://localhost/api/relay/groq/chat/completions", { method: "POST", body: "{}" });
    expect((await POST(req, ctx("groq", "chat", "completions"))).status).toBe(502);
  });
});
