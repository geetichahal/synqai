import { describe, expect, it, vi } from "vitest";
import { checkKey, parseModelIds } from "./key-check";
import { sse, streamResponse } from "./test-utils";

const NOW = 1_000;
const now = () => NOW;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** A fake fetch that answers by the end of the URL path. */
function routes(table: Record<string, () => Response>) {
  return vi.fn<typeof fetch>(async (input) => {
    const url = new URL(String(input));
    const hit = Object.entries(table).find(([end]) => url.pathname.endsWith(end));
    if (!hit) throw new Error(`unexpected ${url}`);
    return hit[1]();
  });
}

const chatOk = () =>
  streamResponse([sse([{ choices: [{ delta: { content: "H" } }] }], { done: true })], {
    headers: { "content-type": "text/event-stream" },
  });

describe("parseModelIds", () => {
  it("reads OpenAI-style and Gemini lists", () => {
    expect(parseModelIds("groq", { data: [{ id: "a" }, { id: "b" }] })).toEqual(["a", "b"]);
    expect(parseModelIds("gemini", { models: [{ name: "models/gemini-x" }] })).toEqual(["gemini-x"]);
  });
});

describe("checkKey", () => {
  it("returns the model list for a working key", async () => {
    const fetchFn = routes({ "/models": () => json({ data: [{ id: "llama-3.3-70b-versatile" }] }) });
    expect(await checkKey("groq", "gsk_x", fetchFn, now)).toEqual({
      ok: true,
      checkedAt: NOW,
      models: ["llama-3.3-70b-versatile"],
    });
    const [, init] = fetchFn.mock.calls[0];
    expect((init!.headers as Record<string, string>).authorization).toBe("Bearer gsk_x");
  });

  it("sends Gemini's key in its own header", async () => {
    const fetchFn = routes({ "/models": () => json({ models: [{ name: "models/gemini-3.5-flash-lite" }] }) });
    const result = await checkKey("gemini", "AIza_x", fetchFn, now);
    expect(result).toMatchObject({ ok: true, models: ["gemini-3.5-flash-lite"] });
    const [url, init] = fetchFn.mock.calls[0];
    expect(String(url)).not.toContain("AIza_x");
    expect((init!.headers as Record<string, string>)["x-goog-api-key"]).toBe("AIza_x");
  });

  it("explains a rejected key", async () => {
    const fetchFn = routes({ "/models": () => json({ error: "bad key" }, 401) });
    expect(await checkKey("mistral", "nope", fetchFn, now)).toMatchObject({ ok: false, kind: "auth" });
  });

  it("counts a rate-limited key as working", async () => {
    const fetchFn = routes({ "/models": () => json({ error: "slow down" }, 429) });
    expect(await checkKey("cerebras", "k", fetchFn, now)).toMatchObject({ ok: true, note: expect.stringContaining("rate limited") });
  });

  it("checks OpenRouter's key endpoint, because its model list is public", async () => {
    const bad = routes({ "/key": () => json({ error: "No auth" }, 401), "/models": () => json({ data: [] }) });
    expect(await checkKey("openrouter", "sk-or-bad", bad, now)).toMatchObject({ ok: false, kind: "auth" });

    const good = routes({ "/key": () => json({ data: { label: "x" } }), "/models": () => json({ data: [{ id: "m:free" }] }) });
    expect(await checkKey("openrouter", "sk-or-ok", good, now)).toMatchObject({ ok: true, models: ["m:free"] });
  });

  it("pings NVIDIA with a 1-token request, using a model it still lists", async () => {
    const fetchFn = routes({ "/chat/completions": chatOk, "/models": () => json({ data: [{ id: "z-ai/glm-5.3-flash" }] }) });
    expect(await checkKey("nvidia", "nvapi-x", fetchFn, now)).toMatchObject({ ok: true });
    const chatCall = fetchFn.mock.calls.find(([u]) => String(u).includes("/chat/completions"))!;
    const body = JSON.parse(String(chatCall[1]!.body));
    expect(body.max_tokens).toBe(1);
    expect(body.model).toBe("z-ai/glm-5.3-flash");
  });

  it("falls back to a ping when there is no model list", async () => {
    const fetchFn = routes({ "/models": () => json({}, 404), "/chat/completions": chatOk });
    expect(await checkKey("mistral", "k", fetchFn, now)).toEqual({ ok: true, checkedAt: NOW });
  });

  it("reports network failures", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => {
      throw new TypeError("fetch failed");
    });
    expect(await checkKey("groq", "k", fetchFn, now)).toMatchObject({ ok: false, kind: "network" });
  });
});
