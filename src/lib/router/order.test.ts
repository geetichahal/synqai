import { describe, expect, it } from "vitest";
import { CATALOG } from "../providers/catalog";
import { completeOrder, moveModel, moveToFront } from "./order";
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

describe("moveToFront", () => {
  const order = defaultOrder(CATALOG);
  const laneOf = (r: { provider: string }) => CATALOG.find((p) => p.id === r.provider)?.lane;
  const lastFree = [...order].reverse().find((r) => laneOf(r) === "free")!;
  const lastPaid = [...order].reverse().find((r) => laneOf(r) === "paid");

  it("makes a free model the first one tried", () => {
    const next = moveToFront(order, lastFree, CATALOG);
    expect(next[0]).toEqual(lastFree);
    expect(next).toHaveLength(order.length);
  });

  it("keeps every other model in its old order", () => {
    const next = moveToFront(order, lastFree, CATALOG);
    expect(next.slice(1)).toEqual(order.filter((r) => r !== lastFree));
  });

  it("moves a paid model to the front of the paid models, still after every free one", () => {
    if (!lastPaid) return;
    const next = moveToFront(order, lastPaid, CATALOG);
    const firstPaidAt = next.findIndex((r) => laneOf(r) === "paid");
    expect(next[firstPaidAt]).toEqual(lastPaid);
    expect(next.slice(0, firstPaidAt).every((r) => laneOf(r) === "free")).toBe(true);
  });

  it("ignores a model that isn't in the order", () => {
    expect(moveToFront(order, { provider: "gemini", model: "nope" }, CATALOG)).toBe(order);
  });
});
