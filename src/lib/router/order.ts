/**
 * The student's model order. The router always tries free models before
 * paid ones, so moves stay within a lane.
 */
import type { ProviderConfig } from "../providers/types";
import { defaultOrder, type ModelRef } from "./router";

const same = (a: ModelRef, b: ModelRef) => a.provider === b.provider && a.model === b.model;

/** A saved order, repaired: catalog models it lacks are added, removed ones dropped. */
export function completeOrder(saved: ModelRef[] | undefined, catalog: ProviderConfig[]): ModelRef[] {
  const all = defaultOrder(catalog);
  if (!saved) return all;
  const kept = saved.filter((r) => all.some((a) => same(a, r)));
  return [...kept, ...all.filter((a) => !kept.some((k) => same(k, a)))];
}

/** Moves a model one place up (-1) or down (+1), past models of the same lane only. */
export function moveModel(order: ModelRef[], ref: ModelRef, direction: -1 | 1, catalog: ProviderConfig[]): ModelRef[] {
  const laneOf = (r: ModelRef) => catalog.find((p) => p.id === r.provider)?.lane;
  const lane = laneOf(ref);
  const from = order.findIndex((r) => same(r, ref));
  if (from === -1) return order;
  let to = from + direction;
  while (to >= 0 && to < order.length && laneOf(order[to]) !== lane) to += direction;
  if (to < 0 || to >= order.length) return order;
  const next = [...order];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

/** Puts a model first among the models of its lane (free models always stay before paid ones). */
export function moveToFront(order: ModelRef[], ref: ModelRef, catalog: ProviderConfig[]): ModelRef[] {
  const laneOf = (r: ModelRef) => catalog.find((p) => p.id === r.provider)?.lane;
  if (!order.some((r) => same(r, ref))) return order;
  const rest = order.filter((r) => !same(r, ref));
  const at = rest.findIndex((r) => laneOf(r) === laneOf(ref));
  return at === -1 ? [...rest, ref] : [...rest.slice(0, at), ref, ...rest.slice(at)];
}
