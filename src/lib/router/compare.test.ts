import { beforeEach, describe, expect, it } from "vitest";
import { ProviderError } from "../providers/errors";
import type { ChatMessage, ChatRequest, ProviderAdapter, ProviderId, StreamEvent } from "../providers/types";
import { QuotaTracker } from "../quota/tracker";
import { compare, comparableModels, pickCompareModels, togglePick, type CompareEvent } from "./compare";
import { SpendTracker } from "./cost";
import { defaultOrder, type ModelRef, type RouterDeps } from "./router";

type Script = (req: ChatRequest) => AsyncIterable<StreamEvent>;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Streams words with a pause between them, so models interleave. */
const words =
  (text: string, pauseMs: number): Script =>
  async function* () {
    for (const w of text.split(" ")) {
      await wait(pauseMs);
      yield { type: "text", text: w + " " };
    }
    yield { type: "usage", usage: { inputTokens: 10, outputTokens: 5 } };
  };

const fails =
  (err: ProviderError): Script =>
  async function* () {
    await wait(1);
    throw err;
  };

let scripts: Partial<Record<string, Script>>;
let deps: RouterDeps;
let tracker: QuotaTracker;
const NOW = Date.parse("2026-12-12T10:00:00Z");

function createAdapter(id: ProviderId): ProviderAdapter {
  return {
    id,
    stream(request) {
      const script = scripts[`${id}/${request.model}`];
      if (!script) throw new Error(`no script for ${id}/${request.model}`);
      return script(request);
    },
  };
}

const GEMINI: ModelRef = { provider: "gemini", model: "gemini-3.5-flash-lite" };
const LLAMA: ModelRef = { provider: "groq", model: "llama-3.3-70b-versatile" };
const GPT_OSS: ModelRef = { provider: "cerebras", model: "gpt-oss-120b" };
const SONNET: ModelRef = { provider: "anthropic", model: "claude-sonnet-5-5" };
const keys = { gemini: "g", groq: "q", cerebras: "c", anthropic: "a" };
const hi: ChatMessage[] = [{ role: "user", content: "Hi" }];
const key = (r: ModelRef) => `${r.provider}/${r.model}`;

beforeEach(() => {
  scripts = {};
  tracker = new QuotaTracker({ now: () => NOW });
  deps = { tracker, spend: new SpendTracker({ now: () => NOW }), createAdapter };
});

async function run(refs: ModelRef[], signal?: AbortSignal) {
  const events: CompareEvent[] = [];
  let error: unknown;
  try {
    for await (const e of compare(hi, refs, { keys, signal }, deps)) events.push(e);
  } catch (e) {
    error = e;
  }
  const textOf = (i: number) =>
    events
      .filter((e) => e.index === i && e.type === "text")
      .map((e) => (e as { text: string }).text)
      .join("")
      .trim();
  return { events, error, textOf };
}

describe("compare", () => {
  it("streams every model's answer, interleaved, each tagged with its position", async () => {
    scripts = { [key(GEMINI)]: words("one two three", 3), [key(LLAMA)]: words("uno dos tres", 4) };
    const r = await run([GEMINI, LLAMA]);
    expect(r.error).toBeUndefined();
    expect(r.textOf(0)).toBe("one two three");
    expect(r.textOf(1)).toBe("uno dos tres");
    expect(r.events.filter((e) => e.type === "done").map((e) => e.index).sort()).toEqual([0, 1]);
    // Arrival order mixes the two, proving they ran at the same time.
    const order = r.events.filter((e) => e.type === "text").map((e) => e.index);
    expect(order).not.toEqual([...order].sort());
  });

  it("keeps the others going when one model fails, and counts every request", async () => {
    scripts = {
      [key(GEMINI)]: words("fine answer", 2),
      [key(LLAMA)]: fails(new ProviderError("rate_limit", "429 Too Many Requests", { retryAfterMs: 30_000 })),
      [key(GPT_OSS)]: words("also fine", 2),
    };
    const r = await run([GEMINI, LLAMA, GPT_OSS]);
    expect(r.textOf(0)).toBe("fine answer");
    expect(r.textOf(2)).toBe("also fine");
    expect(r.events.find((e) => e.index === 1 && e.type === "error")).toMatchObject({ message: "Rate limit reached" });
    expect(tracker.status(GEMINI.provider, GEMINI.model).used.requestsDay).toBe(1);
    expect(tracker.status(LLAMA.provider, LLAMA.model).state).toBe("cooling_down");
  });

  it("reports a model that is resting without calling it", async () => {
    tracker.recordError(LLAMA.provider, LLAMA.model, new ProviderError("rate_limit", "429", { retryAfterMs: 60_000 }));
    scripts = { [key(GEMINI)]: words("ok", 1) };
    const r = await run([GEMINI, LLAMA]);
    expect(r.textOf(0)).toBe("ok");
    expect(r.events.find((e) => e.index === 1 && e.type === "error")).toMatchObject({ retryAt: NOW + 60_000 });
  });

  it("refuses paid models and the wrong number of models", async () => {
    expect((await run([GEMINI, SONNET])).error).toMatchObject({ message: "Only free models can be compared" });
    expect((await run([GEMINI])).error).toBeInstanceOf(Error);
    expect((await run([GEMINI, LLAMA, GPT_OSS, GEMINI])).error).toBeInstanceOf(Error);
  });

  it("stops every model when the student presses Stop", async () => {
    const controller = new AbortController();
    const slow: Script = async function* (req) {
      for (let i = 0; i < 50; i++) {
        await wait(5);
        if (req.signal?.aborted) throw new DOMException("Aborted", "AbortError");
        yield { type: "text", text: "x" };
      }
    };
    scripts = { [key(GEMINI)]: slow, [key(LLAMA)]: slow };
    setTimeout(() => controller.abort(), 30);
    const r = await run([GEMINI, LLAMA], controller.signal);
    expect((r.error as Error).name).toBe("AbortError");
    expect(r.events.some((e) => e.type === "done")).toBe(false);
  });
});

describe("choosing models", () => {
  const order = defaultOrder();

  it("offers only free models with a key that can answer now", () => {
    tracker.recordError(LLAMA.provider, LLAMA.model, new ProviderError("rate_limit", "429", { retryAfterMs: 60_000 }));
    const usable = comparableModels(order, keys, tracker, new Set(["groq/llama-3.1-8b-instant"]));
    expect(usable.map(key)).toEqual(["gemini/gemini-3.5-flash-lite", "groq/openai/gpt-oss-120b", "cerebras/gpt-oss-120b"]);
  });

  it("keeps saved picks that still work and tops up to two", () => {
    const usable = [GEMINI, LLAMA, GPT_OSS];
    expect(pickCompareModels(undefined, usable)).toEqual([GEMINI, LLAMA]);
    expect(pickCompareModels([GPT_OSS], usable)).toEqual([GPT_OSS, GEMINI]);
    expect(pickCompareModels([GPT_OSS, LLAMA, GEMINI], usable)).toEqual([GPT_OSS, LLAMA, GEMINI]);
    expect(pickCompareModels([SONNET], usable)).toEqual([GEMINI, LLAMA]);
  });

  it("toggles between two and three picks", () => {
    expect(togglePick([GEMINI, LLAMA], GPT_OSS)).toEqual([GEMINI, LLAMA, GPT_OSS]);
    expect(togglePick([GEMINI, LLAMA, GPT_OSS], SONNET)).toHaveLength(3);
    expect(togglePick([GEMINI, LLAMA, GPT_OSS], LLAMA)).toEqual([GEMINI, GPT_OSS]);
    expect(togglePick([GEMINI, LLAMA], LLAMA)).toEqual([GEMINI, LLAMA]);
  });
});
