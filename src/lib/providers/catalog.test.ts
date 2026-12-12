import { describe, expect, it } from "vitest";
import { CATALOG, getProvider } from "./catalog";
import { OPENAI_COMPATIBLE } from "./index";

describe("catalog", () => {
  it("lists every provider exactly once", () => {
    const ids = CATALOG.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of Object.keys(OPENAI_COMPATIBLE)) expect(ids).toContain(id);
    expect(ids).toContain("gemini");
    expect(ids).toContain("anthropic");
  });

  it("puts all free providers before paid ones", () => {
    const lanes = CATALOG.map((p) => p.lane);
    expect(lanes.indexOf("paid")).toBeGreaterThan(lanes.lastIndexOf("free"));
  });

  it("gives every paid model a price", () => {
    for (const p of CATALOG.filter((c) => c.lane === "paid")) {
      for (const m of p.models) expect(p.pricing?.[m.id], `${p.id}/${m.id}`).toBeDefined();
    }
  });

  it("puts limits where the limit scope says they are", () => {
    for (const p of CATALOG.filter((c) => c.lane === "free")) {
      if (p.limitScope === "provider") expect(p.limits, p.id).toBeDefined();
      else for (const m of p.models) expect(m.limits, `${p.id}/${m.id}`).toBeDefined();
    }
  });

  it("finds providers by id", () => {
    expect(getProvider("groq").name).toBe("Groq");
    expect(() => getProvider("nope" as never)).toThrow();
  });
});
