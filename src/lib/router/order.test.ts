import { describe, expect, it } from "vitest";
import { CATALOG } from "../providers/catalog";
import { completeOrder, moveModel } from "./order";
import { defaultOrder } from "./router";

const ref = (provider: string, model: string) => ({ provider, model }) as { provider: never; model: string };

describe("completeOrder", () => {
  it("defaults to catalog order", () => {
    expect(completeOrder(undefined, CATALOG)).toEqual(defaultOrder(CATALOG));
  });

  it("keeps the student's order, drops retired models and adds new ones at the end", () => {
    const saved = [ref("groq", "llama-3.1-8b-instant"), ref("nvidia", "retired-model"), ref("gemini", "gemini-3.5-flash-lite")];
    const out = completeOrder(saved, CATALOG);
    expect(out.slice(0, 2)).toEqual([saved[0], saved[2]]);
    expect(out).not.toContainEqual(saved[1]);
    expect(out).toHaveLength(defaultOrder(CATALOG).length);
  });
});

describe("moveModel", () => {
  const order = defaultOrder(CATALOG);

  it("swaps with the neighbour", () => {
    const second = order[1];
    const out = moveModel(order, second, -1, CATALOG);
    expect(out[0]).toEqual(second);
    expect(out[1]).toEqual(order[0]);
  });

  it("does nothing at the top", () => {
    expect(moveModel(order, order[0], -1, CATALOG)).toBe(order);
  });

  it("never moves a paid model above free ones, or a free one below paid ones", () => {
    const firstPaid = order.findIndex((r) => r.provider === "anthropic");
    expect(moveModel(order, order[firstPaid], -1, CATALOG)).toBe(order);
    expect(moveModel(order, order[firstPaid - 1], 1, CATALOG)).toBe(order);
  });
});
