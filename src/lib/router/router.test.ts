import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProviderError } from "../providers/errors";
import type { ChatMessage, ChatRequest, ProviderAdapter, ProviderId, StreamEvent } from "../providers/types";
import { QuotaTracker } from "../quota/tracker";
import { SpendTracker } from "./cost";
import { NoModelAvailableError, route, type RouteOptions, type RouterDeps, type RouterEvent } from "./router";

// ---------- fake providers ----------

type Script = (req: ChatRequest) => AsyncIterable<StreamEvent>;

const ok =
  (text: string, usage = { inputTokens: 10, outputTokens: 5 }): Script =>
  async function* () {
    yield { type: "text", text };
    yield { type: "usage", usage };
  };

const okNoUsage =
  (text: string): Script =>
  async function* () {
    yield { type: "text", text };
  };

const fail =
  (err: unknown): Script =>
  () => ({
    [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(err) }),
  });

const failAfter =
  (text: string, err: unknown): Script =>
  async function* () {
    yield { type: "text", text };
    throw err;
  };

const rateLimit = (ms?: number) => new ProviderError("rate_limit", "429", { retryAfterMs: ms });

let calls: { provider: ProviderId; request: ChatRequest }[];
let scripts: Partial<Record<ProviderId, Script>>;
let clock: number;
let deps: RouterDeps;

function createAdapter(id: ProviderId): ProviderAdapter {
  return {
    id,
    stream(request) {
      calls.push({ provider: id, request });
      const script = scripts[id];
      if (!script) throw new Error(`no script for ${id}`);
      return script(request);
    },
  };
}

beforeEach(() => {
  calls = [];
  scripts = {};
  clock = Date.parse("2026-12-12T10:00:00Z");
  deps = {
    tracker: new QuotaTracker({ now: () => clock }),
    spend: new SpendTracker({ now: () => clock }),
    createAdapter,
  };
});

const hi: ChatMessage[] = [{ role: "user", content: "Hi" }];

async function run(options: RouteOptions, messages = hi) {
  const events: RouterEvent[] = [];
  let error: unknown;
  try {
    for await (const e of route(messages, options, deps)) events.push(e);
  } catch (e) {
    error = e;
  }
  const text = events.flatMap((e) => (e.type === "text" ? [e.text] : [])).join("");
  return { events, text, error, done: events.find((e) => e.type === "done") };
}

// ---------- tests ----------

describe("auto mode", () => {
  it("uses the first free model that has a key", async () => {
    scripts = { gemini: ok("Hello from Gemini") };
    const r = await run({ keys: { gemini: "g", groq: "q" } });
    expect(r.text).toBe("Hello from Gemini");
    expect(r.done).toMatchObject({ provider: "gemini", model: "gemini-3.5-flash-lite", costUsd: 0 });
    expect(calls).toHaveLength(1);
  });

  it("skips providers without a key", async () => {
    scripts = { groq: ok("Hi from Groq") };
    const r = await run({ keys: { groq: "q" } });
    expect(r.done).toMatchObject({ provider: "groq" });
  });

  it("switches to the next model on a 429 and cools the first one down", async () => {
    scripts = { gemini: fail(rateLimit(30_000)), groq: ok("Groq here") };
    const r = await run({ keys: { gemini: "g", groq: "q" } });
    expect(r.text).toBe("Groq here");
    expect(r.events.find((e) => e.type === "fallback")).toMatchObject({
      provider: "gemini",
      reason: "Rate limit reached",
      discardText: false,
    });
    expect(deps.tracker.status("gemini", "gemini-3.5-flash-lite").state).toBe("cooling_down");
  });

  it("tells the UI to clear a half-finished reply when a model fails mid-stream", async () => {
    scripts = { gemini: failAfter("Half an ans", new ProviderError("server", "500")), groq: ok("Full answer") };
    const r = await run({ keys: { gemini: "g", groq: "q" } });
    expect(r.events.find((e) => e.type === "fallback")).toMatchObject({ discardText: true });
    expect(r.done).toMatchObject({ provider: "groq" });
  });

  it("does not even try a model that is cooling down", async () => {
    deps.tracker.recordError("gemini", "gemini-3.5-flash-lite", rateLimit(60_000));
    scripts = { groq: ok("Groq") };
    await run({ keys: { gemini: "g", groq: "q" } });
    expect(calls.map((c) => c.provider)).toEqual(["groq"]);
  });

  it("tries other models of the same provider when limits are per model", async () => {
    scripts = { groq: fail(rateLimit(60_000)) };
    await run({ keys: { groq: "q" } });
    expect(calls.map((c) => c.request.model)).toEqual([
      "llama-3.3-70b-versatile",
      "openai/gpt-oss-120b",
      "llama-3.1-8b-instant",
    ]);
  });

  it("tries a model predicted to be out only after the ready ones", async () => {
    for (let i = 0; i < 15; i++) deps.tracker.recordSuccess("gemini", "gemini-3.5-flash-lite", { inputTokens: 1, outputTokens: 1 });
    scripts = { gemini: ok("Gemini"), groq: fail(rateLimit(60_000)) };
    const r = await run({ keys: { gemini: "g", groq: "q" } });
    expect(calls.map((c) => c.provider)).toEqual(["groq", "groq", "groq", "gemini"]);
    expect(r.done).toMatchObject({ provider: "gemini" });
  });

  it("follows the user's order and skips models they switched off", async () => {
    scripts = { groq: ok("Groq"), gemini: ok("Gemini") };
    const r = await run({
      keys: { gemini: "g", groq: "q" },
      order: [
        { provider: "groq", model: "llama-3.1-8b-instant" },
        { provider: "gemini", model: "gemini-3.5-flash-lite" },
      ],
      disabled: ["groq/llama-3.1-8b-instant"],
    });
    expect(r.done).toMatchObject({ provider: "gemini" });
  });

  it("estimates usage when the provider sends none", async () => {
    scripts = { gemini: okNoUsage("a".repeat(400)) };
    const r = await run({ keys: { gemini: "g" } });
    expect(r.done).toMatchObject({ usageEstimated: true, usage: { outputTokens: 100 } });
    expect(deps.tracker.status("gemini", "gemini-3.5-flash-lite").used.requestsDay).toBe(1);
  });

  it("trims history for a small-context model and says how much was dropped", async () => {
    const long: ChatMessage[] = [];
    for (let i = 0; i < 20; i++) {
      long.push({ role: "user", content: "question ".repeat(300) });
      long.push({ role: "assistant", content: "answer ".repeat(300) });
    }
    long.push({ role: "user", content: "Last question" });
    // A small-context model, like some free tiers have.
    deps.catalog = [
      { id: "mistral", name: "Small", lane: "free", limitScope: "provider", keyUrl: "", models: [{ id: "tiny", label: "Tiny", contextWindow: 8_000 }] },
    ];
    deps.tracker = new QuotaTracker({ now: () => clock, catalog: deps.catalog });
    scripts = { mistral: ok("Small model") };
    const r = await run({ keys: { mistral: "m" } }, long);
    const attempt = r.events.find((e) => e.type === "attempt");
    expect(attempt).toMatchObject({ provider: "mistral", model: "tiny" });
    expect(attempt && "droppedMessages" in attempt && attempt.droppedMessages).toBeGreaterThan(0);
    const sent = calls[0].request.messages;
    expect(sent.at(-1)!.content).toBe("Last question");
    expect(sent[0].role).toBe("user");
  });

  it("lets Stop through without switching, and still counts the request", async () => {
    const abort = new DOMException("aborted", "AbortError");
    scripts = { gemini: failAfter("partial", abort), groq: ok("never") };
    const r = await run({ keys: { gemini: "g", groq: "q" } });
    expect(r.error).toBe(abort);
    expect(calls).toHaveLength(1);
    expect(deps.tracker.status("gemini", "gemini-3.5-flash-lite").used.requestsDay).toBe(1);
  });
});

describe("a rejected key", () => {
  it("skips the provider's other models instead of trying the same bad key again", async () => {
    scripts = { groq: fail(new ProviderError("auth", "Invalid API Key", { status: 401 })), gemini: ok("Gemini") };
    const order = [
      { provider: "groq" as const, model: "llama-3.3-70b-versatile" },
      { provider: "groq" as const, model: "openai/gpt-oss-120b" },
      { provider: "gemini" as const, model: "gemini-3.5-flash-lite" },
    ];
    const r = await run({ keys: { groq: "bad", gemini: "g" }, order });
    expect(calls.map((c) => c.provider)).toEqual(["groq", "gemini"]);
    expect(r.events.filter((e) => e.type === "fallback")).toHaveLength(1);
    expect(r.done).toMatchObject({ provider: "gemini" });
  });
});

describe("when nothing is available", () => {
  it("asks for a key when there are none", async () => {
    const r = await run({ keys: {} });
    expect(r.error).toBeInstanceOf(NoModelAvailableError);
    expect((r.error as NoModelAvailableError).reason).toBe("no_keys");
  });

  it("says when the soonest model frees up", async () => {
    deps.tracker.recordError("gemini", "gemini-3.5-flash-lite", rateLimit(90_000));
    const r = await run({ keys: { gemini: "g" } });
    const err = r.error as NoModelAvailableError;
    expect(err.reason).toBe("all_busy");
    expect(err.retryAt).toBe(clock + 90_000);
  });

  it("reports the last error when every model failed", async () => {
    scripts = { gemini: fail(new ProviderError("auth", "401")) };
    const r = await run({ keys: { gemini: "bad" } });
    const err = r.error as NoModelAvailableError;
    expect(err.reason).toBe("all_failed");
    expect(err.lastError?.kind).toBe("auth");
  });
});

describe("paid lane", () => {
  const paidOn = { enabled: true, monthlyCapUsd: 2, approval: "ask" as const };

  it("is never used when switched off", async () => {
    scripts = { gemini: fail(rateLimit(60_000)), anthropic: ok("Claude") };
    const r = await run({ keys: { gemini: "g", anthropic: "a" } });
    expect(calls.map((c) => c.provider)).toEqual(["gemini"]);
    expect(r.error).toBeInstanceOf(NoModelAvailableError);
  });

  it("is used only after every free model, and only with the user's OK", async () => {
    scripts = { gemini: fail(rateLimit(60_000)), anthropic: ok("Claude", { inputTokens: 1_000, outputTokens: 500 }) };
    const confirmPaid = vi.fn(async () => true);
    deps.confirmPaid = confirmPaid;
    const r = await run({ keys: { gemini: "g", anthropic: "a" }, paid: paidOn });

    expect(calls.map((c) => c.provider)).toEqual(["gemini", "anthropic"]);
    expect(confirmPaid).toHaveBeenCalledOnce();
    expect(confirmPaid.mock.calls[0]).toMatchObject([{ provider: "anthropic", model: "claude-opus-5-5", remainingUsd: 2 }]);
    expect(r.done).toMatchObject({ provider: "anthropic", costUsd: 0.014 });
    expect(deps.spend.spentThisMonth()).toBeCloseTo(0.014);
  });

  it("stops if the user says no", async () => {
    scripts = { gemini: fail(rateLimit(60_000)), anthropic: ok("Claude") };
    deps.confirmPaid = async () => false;
    const r = await run({ keys: { gemini: "g", anthropic: "a" }, paid: paidOn });
    expect((r.error as NoModelAvailableError).reason).toBe("paid_declined");
    expect(calls.map((c) => c.provider)).toEqual(["gemini"]);
  });

  it("does not ask when approval is automatic", async () => {
    scripts = { anthropic: ok("Claude") };
    const confirmPaid = vi.fn(async () => true);
    deps.confirmPaid = confirmPaid;
    await run({ keys: { anthropic: "a" }, paid: { ...paidOn, approval: "auto" } });
    expect(confirmPaid).not.toHaveBeenCalled();
  });

  it("never goes over the cap: skips models whose worst case doesn't fit", async () => {
    deps.spend.add(1.985); // $0.015 left. Worst cases at 2048 output tokens: Opus ~$0.041, Sonnet ~$0.020, Haiku ~$0.001
    scripts = { anthropic: ok("Claude") };
    const r = await run({ keys: { anthropic: "a" }, paid: { ...paidOn, approval: "auto" } });
    // Opus and Sonnet don't fit; Haiku does.
    expect(calls.map((c) => c.request.model)).toEqual(["claude-haiku-5-5"]);
    expect(r.done).toMatchObject({ model: "claude-haiku-5-5" });
  });

  it("judges the worst case by the prompt's bytes, not the estimate (emoji, Hindi, code)", async () => {
    // ~60k bytes but only ~20k estimated tokens. On Opus ($4/M input) the bytes alone cost $0.24.
    const emoji: ChatMessage[] = [{ role: "user", content: "🙂".repeat(15_000) }];
    deps.spend.add(1.8); // $0.20 left: enough by the estimate (~$0.08 + output), not by the bytes
    scripts = { anthropic: ok("Claude") };
    const order = [{ provider: "anthropic" as const, model: "claude-opus-5-5" }];
    const r = await run({ keys: { anthropic: "a" }, order, paid: { ...paidOn, approval: "auto" } }, emoji);
    expect((r.error as NoModelAvailableError).reason).toBe("cap_reached");
    expect(calls).toHaveLength(0);
  });

  it("records a paid reply at its upper bound when the provider sends no token counts", async () => {
    scripts = { anthropic: okNoUsage("Claude answers") };
    const order = [{ provider: "anthropic" as const, model: "claude-haiku-5-5" }];
    const r = await run({ keys: { anthropic: "a" }, order, paid: { ...paidOn, approval: "auto" } });
    // "Hi" is 2 bytes + 10 overhead; the reply is 14 bytes.
    expect(r.done).toMatchObject({ usage: { inputTokens: 12, outputTokens: 14 }, usageEstimated: true });
  });

  it("reports the cap when no paid model fits", async () => {
    deps.spend.add(2);
    scripts = { anthropic: ok("Claude") };
    const r = await run({ keys: { anthropic: "a" }, paid: { ...paidOn, approval: "auto" } });
    expect((r.error as NoModelAvailableError).reason).toBe("cap_reached");
    expect(calls).toHaveLength(0);
  });
});

describe("locked mode", () => {
  it("uses only the chosen model, even when others come first", async () => {
    scripts = { groq: ok("Groq 8B"), gemini: ok("Gemini") };
    const r = await run({
      keys: { gemini: "g", groq: "q" },
      mode: { type: "locked", provider: "groq", model: "llama-3.1-8b-instant" },
    });
    expect(r.done).toMatchObject({ model: "llama-3.1-8b-instant" });
  });

  it("passes the error on instead of switching", async () => {
    scripts = { gemini: fail(rateLimit(10_000)), groq: ok("Groq") };
    const r = await run({
      keys: { gemini: "g", groq: "q" },
      mode: { type: "locked", provider: "gemini", model: "gemini-3.5-flash-lite" },
    });
    expect((r.error as ProviderError).kind).toBe("rate_limit");
    expect(calls.map((c) => c.provider)).toEqual(["gemini"]);
  });
});

describe("telling the model who it is", () => {
  const withSystem: ChatMessage[] = [{ role: "system", content: "You are SynqAI." }, ...hi];
  const systemOf = (i: number) => calls[i].request.messages[0];

  it("names the model and provider in the system message when asked to", async () => {
    scripts = { gemini: ok("Hi") };
    await run({ keys: { gemini: "g" }, identify: true }, withSystem);
    expect(systemOf(0).role).toBe("system");
    expect(systemOf(0).content).toMatch(/^You are SynqAI\.\n\n/);
    expect(systemOf(0).content).toContain("written by Gemini 3.5 Flash-Lite, from Google Gemini");
    expect(calls[0].request.messages).toHaveLength(2);
  });

  it("gives the next model its own name after a switch", async () => {
    scripts = { gemini: fail(rateLimit()), groq: ok("Groq here") };
    await run({ keys: { gemini: "g", groq: "q" }, identify: true }, withSystem);
    expect(systemOf(0).content).toContain("from Google Gemini");
    expect(systemOf(1).content).toContain("from Groq");
    expect(systemOf(1).content).not.toContain("Google Gemini");
  });

  it("leaves the messages alone when not asked (background jobs)", async () => {
    scripts = { gemini: ok("Hi") };
    await run({ keys: { gemini: "g" } }, withSystem);
    expect(systemOf(0).content).toBe("You are SynqAI.");
  });
});

describe("one retry after a provider hiccup", () => {
  const server = () => new ProviderError("server", "503 overloaded");
  const network = () => new ProviderError("network", "fetch failed");
  /** Fails the first `n` calls, then answers. */
  const flaky =
    (n: number, err: () => ProviderError, text = "Second time lucky"): Script =>
    (req) => {
      const tries = calls.filter((c) => c.request.model === req.model).length;
      return tries <= n ? fail(err())(req) : ok(text)(req);
    };
  let slept: number[];
  beforeEach(() => {
    slept = [];
    deps.sleep = async (ms) => void slept.push(ms);
  });

  it("tries a single model again after a server error, once, after a short wait", async () => {
    scripts = { gemini: flaky(1, server) };
    const r = await run({ keys: { gemini: "g" } });
    expect(r.text).toBe("Second time lucky");
    expect(calls).toHaveLength(2);
    expect(slept).toEqual([1200]);
    expect(r.events.map((e) => e.type)).toEqual(["attempt", "fallback", "attempt", "text", "done"]);
  });

  it("also retries after a network error", async () => {
    scripts = { gemini: flaky(1, network) };
    const r = await run({ keys: { gemini: "g" } });
    expect(r.done).toMatchObject({ provider: "gemini" });
  });

  it("gives up after the one retry", async () => {
    scripts = { gemini: fail(server()) };
    const r = await run({ keys: { gemini: "g" } });
    expect(calls).toHaveLength(2);
    expect(r.error).toBeInstanceOf(NoModelAvailableError);
    expect((r.error as NoModelAvailableError).reason).toBe("all_failed");
  });

  it("doesn't retry when another model can answer straight away", async () => {
    scripts = { gemini: fail(server()), groq: ok("Groq answers") };
    const r = await run({ keys: { gemini: "g", groq: "q" } });
    expect(r.done).toMatchObject({ provider: "groq" });
    expect(calls.map((c) => c.provider)).toEqual(["gemini", "groq"]);
    expect(slept).toEqual([]);
  });

  it("doesn't retry rate limits, rejected keys or a reply that had already started", async () => {
    scripts = { gemini: fail(rateLimit(30_000)) };
    await run({ keys: { gemini: "g" } });
    expect(calls).toHaveLength(1);

    calls = [];
    deps.tracker = new QuotaTracker({ now: () => clock });
    scripts = { gemini: fail(new ProviderError("auth", "401")) };
    await run({ keys: { gemini: "g" } });
    expect(calls).toHaveLength(1);

    calls = [];
    deps.tracker = new QuotaTracker({ now: () => clock });
    scripts = { gemini: failAfter("Half", server()) };
    await run({ keys: { gemini: "g" } });
    expect(calls).toHaveLength(1);
    expect(slept).toEqual([]);
  });

  it("retries the free model before offering a paid one", async () => {
    scripts = { gemini: flaky(1, server, "Free after all"), anthropic: ok("Paid answer") };
    const confirmPaid = vi.fn(async () => true);
    deps.confirmPaid = confirmPaid;
    const r = await run({ keys: { gemini: "g", anthropic: "a" }, paid: { enabled: true, monthlyCapUsd: 5, approval: "ask" } });
    expect(r.text).toBe("Free after all");
    expect(confirmPaid).not.toHaveBeenCalled();
  });

  it("stops waiting when the user presses Stop", async () => {
    scripts = { gemini: fail(server()) };
    const controller = new AbortController();
    deps.sleep = async (_ms, signal) => {
      controller.abort();
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    };
    const r = await run({ keys: { gemini: "g" }, signal: controller.signal });
    expect((r.error as Error).name).toBe("AbortError");
    expect(calls).toHaveLength(1);
  });

  it("asks a model resting after a server error when nothing else is left, instead of saying all are resting", async () => {
    deps.tracker.recordError("gemini", "gemini-3.5-flash-lite", server());
    expect(deps.tracker.status("gemini", "gemini-3.5-flash-lite")).toMatchObject({ state: "cooling_down", softCooldown: true });
    scripts = { gemini: ok("Back already") };
    const r = await run({ keys: { gemini: "g" } });
    expect(r.text).toBe("Back already");
  });

  it("still tries a resting model last, after every ready one", async () => {
    deps.tracker.recordError("gemini", "gemini-3.5-flash-lite", server());
    scripts = { gemini: ok("Gemini"), groq: ok("Groq") };
    const r = await run({ keys: { gemini: "g", groq: "q" } });
    expect(r.done).toMatchObject({ provider: "groq" });
    expect(calls.map((c) => c.provider)).toEqual(["groq"]);
  });

  it("respects a rate-limit rest: no surprise call to a provider that said wait", async () => {
    deps.tracker.recordError("gemini", "gemini-3.5-flash-lite", rateLimit(60_000));
    scripts = { gemini: ok("Should not be called") };
    const r = await run({ keys: { gemini: "g" } });
    expect(calls).toHaveLength(0);
    expect((r.error as NoModelAvailableError).reason).toBe("all_busy");
  });
});

describe("tracker: short rests vs provider limits", () => {
  it("a provider-set limit replaces a short rest, and a short rest never shortens a limit", () => {
    const t = new QuotaTracker({ now: () => clock });
    t.recordError("gemini", "gemini-3.5-flash-lite", new ProviderError("server", "500"));
    t.recordError("gemini", "gemini-3.5-flash-lite", rateLimit(10_000));
    let s = t.status("gemini", "gemini-3.5-flash-lite");
    expect(s.softCooldown).toBeUndefined();
    expect(s.availableAt).toBe(clock + 10_000);

    t.recordError("gemini", "gemini-3.5-flash-lite", new ProviderError("server", "500"));
    s = t.status("gemini", "gemini-3.5-flash-lite");
    expect(s.softCooldown).toBeUndefined();
    expect(s.reason).toBe("Rate limited by provider");
  });
});
