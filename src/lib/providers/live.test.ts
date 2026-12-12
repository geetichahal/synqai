/**
 * Live checks against real providers. Skipped unless a key is set, so normal
 * `npm test` never uses quota. Run with: npm run test:live
 * Keys come from the environment only; they are never written to disk here.
 */
import { describe, expect, it } from "vitest";
import { createAdapter } from "./index";
import { collect } from "./test-utils";
import type { ProviderId } from "./types";

const LIVE: { id: ProviderId; env: string; model: string }[] = [
  { id: "gemini", env: "GEMINI_API_KEY", model: process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite" },
  { id: "groq", env: "GROQ_API_KEY", model: process.env.GROQ_MODEL ?? "llama-3.1-8b-instant" },
  { id: "nvidia", env: "NVIDIA_API_KEY", model: process.env.NVIDIA_MODEL ?? "z-ai/glm-5.3-flash" },
];

for (const { id, env, model } of LIVE) {
  const key = process.env[env];
  describe.skipIf(!key)(`live: ${id}`, () => {
    it("streams a short reply and reports usage", { timeout: 30_000 }, async () => {
      const { events, text } = await collect(
        createAdapter(id).stream(
          {
            model,
            messages: [
              { role: "system", content: "Answer in one short sentence." },
              { role: "user", content: "What is the capital of France?" },
            ],
            maxOutputTokens: 200,
          },
          key!,
        ),
      );
      console.log(`[${id}] ${text.trim()}`);
      expect(text).toMatch(/paris/i);
      const usage = events.find((e) => e.type === "usage");
      expect(usage).toBeDefined();
    });

    it("reports a wrong key as an auth error", { timeout: 30_000 }, async () => {
      const err = await collect(
        createAdapter(id).stream({ model, messages: [{ role: "user", content: "hi" }] }, "invalid-key-123"),
      ).catch((e) => e);
      expect(err.kind).toBe("auth");
    });
  });
}

describe.skipIf(!process.env.GEMINI_API_KEY)("live: router", () => {
  it("switches from a provider with a bad key to Gemini", { timeout: 30_000 }, async () => {
    const { route } = await import("../router/router");
    const { QuotaTracker } = await import("../quota/tracker");
    const { SpendTracker } = await import("../router/cost");
    const deps = { tracker: new QuotaTracker(), spend: new SpendTracker() };
    const events = [];
    for await (const e of route(
      [{ role: "user", content: "Reply with just the word: pong" }],
      {
        keys: { gemini: process.env.GEMINI_API_KEY, groq: "invalid-key-123" },
        order: [
          { provider: "groq", model: "llama-3.1-8b-instant" },
          { provider: "gemini", model: process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite" },
        ],
        maxOutputTokens: 200,
      },
      deps,
    )) events.push(e);
    console.log("[router]", events.map((e) => e.type).join(" -> "));
    expect(events[0]).toMatchObject({ type: "attempt", provider: "groq" });
    expect(events.find((e) => e.type === "fallback")).toMatchObject({ provider: "groq", reason: "API key was rejected" });
    expect(events.at(-1)).toMatchObject({ type: "done", provider: "gemini" });
    expect(deps.tracker.status("groq", "llama-3.1-8b-instant").state).toBe("key_invalid");
  });

  it("compares Gemini with a model whose key is bad: one answers, one shows its error", { timeout: 30_000 }, async () => {
    const { compare } = await import("../router/compare");
    const { QuotaTracker } = await import("../quota/tracker");
    const { SpendTracker } = await import("../router/cost");
    const deps = { tracker: new QuotaTracker(), spend: new SpendTracker() };
    const events = [];
    for await (const e of compare(
      [{ role: "user", content: "Reply with just the word: pong" }],
      [
        { provider: "gemini", model: process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite" },
        { provider: "groq", model: "llama-3.1-8b-instant" },
      ],
      { keys: { gemini: process.env.GEMINI_API_KEY, groq: "invalid-key-123" }, maxOutputTokens: 200 },
      deps,
    )) events.push(e);
    console.log("[compare]", events.map((e) => `${e.index}:${e.type}`).join(" "));
    const text = events.flatMap((e) => (e.index === 0 && e.type === "text" ? [e.text] : [])).join("");
    expect(text.toLowerCase()).toContain("pong");
    expect(events.find((e) => e.index === 0 && e.type === "done")).toBeTruthy();
    expect(events.find((e) => e.index === 1 && e.type === "error")).toMatchObject({ message: "API key was rejected" });
  });
});

// Fake keys against every real provider: each must say "rejected". This checks
// every endpoint address and the error mapping without needing real keys.
describe.skipIf(!process.env.LIVE_KEYCHECK)("live: key check rejects fake keys everywhere", () => {
  const ids = ["gemini", "groq", "nvidia", "openrouter", "cerebras", "mistral", "openai", "anthropic"] as const;
  it.each(ids)("%s", { timeout: 30_000 }, async (id) => {
    const { checkKey } = await import("./key-check");
    const result = await checkKey(id, "invalid-key-123");
    console.log(`[keycheck] ${id}:`, JSON.stringify(result));
    expect(result).toMatchObject({ ok: false, kind: "auth" });
  });
});

describe.skipIf(!process.env.GEMINI_API_KEY)("live: key check with a real Gemini key", () => {
  it("lists models including the catalog default", { timeout: 30_000 }, async () => {
    const { checkKey } = await import("./key-check");
    const result = await checkKey("gemini", process.env.GEMINI_API_KEY!);
    expect(result.ok).toBe(true);
    const models = result.ok ? (result.models ?? []) : [];
    console.log(`[keycheck] gemini models: ${models.length}, has default: ${models.includes("gemini-3.5-flash-lite")}`);
    expect(models).toContain("gemini-3.5-flash-lite");
  });
});

// The prompt improver must rewrite, not answer, and keep the student's intent.
describe.skipIf(!process.env.GEMINI_API_KEY)("live: prompt improver", () => {
  for (const style of ["specific", "structured", "detailed"] as const) {
    it(`rewrites a vague draft (${style})`, { timeout: 30_000 }, async () => {
      const { buildImproveMessages, cleanImproved } = await import("../prompt/optimize");
      const { createAdapter } = await import("./index");
      const adapter = createAdapter("gemini");
      let text = "";
      for await (const e of adapter.stream(
        {
          model: process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite",
          messages: buildImproveMessages("explain normalization", style),
          maxOutputTokens: 600,
        },
        process.env.GEMINI_API_KEY!,
      )) {
        if (e.type === "text") text += e.text;
      }
      const out = cleanImproved(text);
      console.log(`[improve:${style}]\n${out}\n`);
      expect(out.toLowerCase()).toContain("normali");
      expect(out.length).toBeGreaterThan("explain normalization".length);
      // A rewrite stays a request; an answer would run long and define 1NF etc.
      expect(out.length).toBeLessThan(1200);
      expect(out).not.toMatch(/^(improved|rewritten) prompt/i);
    });
  }
});

// Memory: a real model must return parseable JSON with a summary and lasting facts, and no secrets.
describe.skipIf(!process.env.GEMINI_API_KEY)("live: memory summary", () => {
  it("summarises a chat and picks up facts, not secrets", { timeout: 30_000 }, async () => {
    const { buildSummaryRequest, parseSummary, mergeNotes } = await import("../memory/memory");
    const { createAdapter } = await import("./index");
    const chat = [
      { id: "1", role: "user" as const, content: "I'm a 3rd-year B.Tech CSE student and my DBMS exam is on 18 December. My college wifi password is tiger123. What is 2NF?" },
      { id: "2", role: "assistant" as const, content: "2NF means the table is in 1NF and every non-key column depends on the whole primary key, not just part of a composite key. Example: in (StudentID, CourseID, StudentName), StudentName depends only on StudentID, so split it into its own table." },
      { id: "3", role: "user" as const, content: "Please always explain with small table examples. And 3NF?" },
      { id: "4", role: "assistant" as const, content: "3NF: in 2NF and no transitive dependencies. If DeptName depends on DeptID which depends on EmployeeID, move DeptName to a Department table." },
    ];
    let text = "";
    for await (const e of createAdapter("gemini").stream(
      { model: process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite", messages: buildSummaryRequest(undefined, chat, []), maxOutputTokens: 800 },
      process.env.GEMINI_API_KEY!,
    )) {
      if (e.type === "text") text += e.text;
    }
    const result = parseSummary(text);
    console.log("[memory]", JSON.stringify(result, null, 2));
    expect(result).not.toBeNull();
    expect(result!.summary.toLowerCase()).toMatch(/2nf|second normal/);
    expect(result!.summary.toLowerCase()).toMatch(/3nf|third normal/);
    const notes = mergeNotes([], result!.facts, 0, () => "x");
    const all = notes.map((n) => n.text).join(" ").toLowerCase();
    expect(all).toMatch(/dbms|exam/);
    expect(all + result!.summary.toLowerCase()).not.toContain("tiger123");
  });
});
