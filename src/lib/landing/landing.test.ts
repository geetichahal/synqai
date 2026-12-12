import { describe, expect, it } from "vitest";
import { CATALOG } from "../providers/catalog";
import { addUp, demoAsk, demoDrain, demoRefill, demoStart, freeAllowances, DEMO_QA } from "./landing";

describe("freeAllowances", () => {
  const all = freeAllowances(CATALOG);
  const byId = Object.fromEntries(all.map((a) => [a.id, a]));

  it("lists only free providers", () => {
    expect(all.map((a) => a.id).sort()).toEqual(["cerebras", "gemini", "groq", "mistral", "nvidia", "openrouter"]);
  });

  it("adds up per-model daily limits and counts a shared one once", () => {
    const groqModels = CATALOG.find((p) => p.id === "groq")!.models;
    expect(byId.groq.requestsPerDay).toBe(groqModels.reduce((n, m) => n + m.limits!.requestsPerDay!, 0));
    expect(byId.openrouter.requestsPerDay).toBe(50);
    expect(byId.openrouter.models).toBe(2);
  });

  it("has no daily number for providers with only a per-minute limit", () => {
    expect(byId.nvidia.requestsPerDay).toBeUndefined();
    expect(byId.nvidia.requestsPerMinute).toBe(40);
  });
});

describe("addUp", () => {
  const all = freeAllowances(CATALOG);

  it("sums the picked providers", () => {
    const t = addUp(all, new Set(["gemini", "openrouter"]));
    expect(t.requestsPerDay).toBe(1050);
    expect(t.uncapped).toEqual([]);
    expect(t.models).toBe(3);
  });

  it("lists picked providers without a daily limit", () => {
    const t = addUp(all, new Set(["gemini", "nvidia", "mistral"]));
    expect(t.requestsPerDay).toBe(1000);
    expect(t.uncapped.map((a) => a.id)).toEqual(["nvidia", "mistral"]);
  });

  it("is zero with nothing picked", () => {
    expect(addUp(all, new Set())).toEqual({ requestsPerDay: 0, uncapped: [], models: 0 });
  });
});

describe("switching demo", () => {
  const start = demoStart(["A", "B", "C"]);

  it("answers with the first model until its quota runs out, then switches", () => {
    let s = start;
    for (let i = 0; i < 4; i++) s = demoAsk(s);
    expect(s.turns.map((t) => t.by)).toEqual([0, 0, 0, 1]);
    expect(s.turns[3].skipped).toEqual([0]);
    expect(s.turns[3].question).toBe(DEMO_QA[3].question);
  });

  it("skips a drained model straight away", () => {
    const s = demoAsk(demoDrain(start, 0));
    expect(s.turns[0]).toMatchObject({ by: 1, skipped: [0] });
    expect(s.models[0].left).toBe(0);
  });

  it("reports when every model is used up, and refills", () => {
    let s = [0, 1, 2].reduce(demoDrain, start);
    s = demoAsk(s);
    expect(s.turns[0]).toMatchObject({ by: -1, skipped: [0, 1, 2] });
    s = demoAsk(demoRefill(s));
    expect(s.turns[1].by).toBe(0);
  });

  it("cycles through the questions", () => {
    let s = start;
    for (let i = 0; i <= DEMO_QA.length; i++) s = demoAsk(demoRefill(s));
    expect(s.turns.at(-1)!.question).toBe(DEMO_QA[0].question);
  });
});
