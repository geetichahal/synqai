import { describe, expect, it } from "vitest";
import { CATALOG } from "./catalog";
import { GUIDES, looksLikeOtherProvider } from "./guide";
import type { KeyCheck } from "./key-check";
import { applyLimitOverrides, unavailableModels } from "./overrides";

describe("guides", () => {
  it("covers every catalog provider", () => {
    for (const p of CATALOG) expect(GUIDES.some((g) => g.id === p.id), p.id).toBe(true);
  });

  it("spots a key pasted into the wrong box", () => {
    expect(looksLikeOtherProvider("gemini", "gsk_abc")).toBe("groq");
    expect(looksLikeOtherProvider("openai", "sk-ant-abc")).toBe("anthropic");
    expect(looksLikeOtherProvider("openai", "sk-or-abc")).toBe("openrouter");
  });

  it("stays quiet for a matching or unknown key", () => {
    expect(looksLikeOtherProvider("groq", "gsk_abc")).toBeNull();
    expect(looksLikeOtherProvider("anthropic", "sk-ant-abc")).toBeNull();
    expect(looksLikeOtherProvider("mistral", "abc123")).toBeNull();
  });
});

describe("overrides", () => {
  it("replaces per-model and shared limits", () => {
    const out = applyLimitOverrides(CATALOG, {
      "groq/llama-3.1-8b-instant": { requestsPerDay: 5 },
      openrouter: { requestsPerDay: 1000 },
    });
    expect(out.find((p) => p.id === "groq")!.models.find((m) => m.id === "llama-3.1-8b-instant")!.limits).toEqual({ requestsPerDay: 5 });
    expect(out.find((p) => p.id === "openrouter")!.limits).toEqual({ requestsPerDay: 1000 });
    expect(out.find((p) => p.id === "gemini")).toEqual(CATALOG.find((p) => p.id === "gemini"));
  });

  it("lists catalog models missing from a key's live model list", () => {
    const checks: Record<string, KeyCheck> = {
      groq: { ok: true, checkedAt: 0, models: ["llama-3.1-8b-instant", "openai/gpt-oss-120b"] },
      gemini: { ok: true, checkedAt: 0 }, // no list: assume all fine
      mistral: { ok: false, checkedAt: 0, kind: "auth", message: "" },
    };
    expect(unavailableModels(CATALOG, checks)).toEqual(["groq/llama-3.3-70b-versatile"]);
  });
});
