"use client";
/**
 * The current time for countdowns like "back in 2 min", refreshed every few seconds.
 *
 * Next.js prerenders the page shell, and "now" can't be baked into HTML. So the
 * server snapshot is a fixed 0, and the real time is read only in the browser
 * (React swaps to it right after hydration).
 */
import { useSyncExternalStore } from "react";

const TICK_MS = 5_000;
let current = 0;
const listeners = new Set<() => void>();
let timer: number | undefined;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (timer === undefined) {
    timer = window.setInterval(() => {
      current = Date.now();
      listeners.forEach((l) => l());
    }, TICK_MS);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer !== undefined) {
      window.clearInterval(timer);
      timer = undefined;
    }
  };
}

function getSnapshot(): number {
  if (current === 0) current = Date.now();
  return current;
}

export function useNow(): number {
  return useSyncExternalStore(subscribe, getSnapshot, () => 0);
}
