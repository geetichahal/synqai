"use client";
/**
 * Runs the router in the browser and turns its events into chat messages.
 *
 * The reply being written lives in React state (`live`) and is saved to
 * storage only when it finishes, instead of one storage write per word.
 */
import { useCallback, useRef, useState } from "react";
import { CATALOG } from "../providers/catalog";
import { ProviderError } from "../providers/errors";
import { createAdapter } from "../providers/index";
import { applyLimitOverrides, unavailableModels } from "../providers/overrides";
import { isAbortError } from "../providers/sse";
import type { ChatMessage } from "../providers/types";
import { addActivity, type ActivityEntry } from "../quota/dashboard";
import { QuotaTracker } from "../quota/tracker";
import { SpendTracker } from "../router/cost";
import { completeOrder } from "../router/order";
import { NoModelAvailableError, route, type PaidOffer } from "../router/router";
import { relayFetch } from "../relay";
import { activityStore, chatStore, checksStore, keysStore, limitsStore, quotaStore, settingsStore, spendStore, type UiMessage } from "./store";

export const SYSTEM_PROMPT =
  "You are SynqAI, a helpful study assistant for students. Answer clearly and accurately. Use Markdown for structure and code.";

export interface PendingPaid {
  offer: PaidOffer;
  answer: (yes: boolean) => void;
}

const newId = () => crypto.randomUUID();

/** Builds the conversation sent to the model from finished messages. */
export function toChatMessages(history: UiMessage[]): ChatMessage[] {
  return [
    { role: "system", content: SYSTEM_PROMPT },
    ...history
      .filter((m) => m.role === "user" || (m.meta?.status === "done" && m.content))
      .map((m) => ({ role: m.role, content: m.content })),
  ];
}

export function useChat() {
  const [live, setLive] = useState<UiMessage | null>(null);
  const [pendingPaid, setPendingPaid] = useState<PendingPaid | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const send = useCallback(async (text: string) => {
    const content = text.trim();
    if (!content || abortRef.current) return;

    const userMessage: UiMessage = { id: newId(), role: "user", content, createdAt: Date.now() };
    chatStore.set((prev) => [...prev, userMessage]);
    const history = chatStore.get();

    let reply: UiMessage = {
      id: newId(),
      role: "assistant",
      content: "",
      createdAt: Date.now(),
      meta: { status: "streaming", switches: [] },
    };
    const update = (change: (r: UiMessage) => UiMessage) => {
      reply = change(reply);
      setLive(reply);
    };
    setLive(reply);

    const controller = new AbortController();
    abortRef.current = controller;
    const catalog = applyLimitOverrides(CATALOG, limitsStore.get());
    const tracker = new QuotaTracker({ state: quotaStore.get() ?? undefined, catalog });
    const spend = new SpendTracker({ state: spendStore.get() ?? undefined });
    const settings = settingsStore.get();
    const activity: ActivityEntry[] = [];

    try {
      for await (const event of route(
        toChatMessages(history),
        {
          keys: keysStore.get(),
          mode: settings.mode,
          paid: settings.paid,
          // Models switched off by the student, plus ones their key can't use.
          disabled: [...settings.disabled, ...unavailableModels(catalog, checksStore.get())],
          order: completeOrder(settings.order, catalog),
          signal: controller.signal,
        },
        {
          tracker,
          spend,
          catalog,
          createAdapter: (id) => createAdapter(id, relayFetch),
          confirmPaid: (offer) => new Promise<boolean>((resolve) => setPendingPaid({ offer, answer: resolve })),
        },
      )) {
        if (event.type === "attempt") {
          update((r) => ({
            ...r,
            meta: { ...r.meta!, provider: event.provider, model: event.model, lane: event.lane, droppedMessages: event.droppedMessages },
          }));
        } else if (event.type === "text") {
          update((r) => ({ ...r, content: r.content + event.text }));
        } else if (event.type === "fallback") {
          activity.push({ t: Date.now(), provider: event.provider, model: event.model, outcome: "switched", reason: event.reason });
          update((r) => ({
            ...r,
            content: event.discardText ? "" : r.content,
            meta: { ...r.meta!, switches: [...r.meta!.switches, { provider: event.provider, model: event.model, reason: event.reason }] },
          }));
        } else if (event.type === "done") {
          activity.push({
            t: Date.now(),
            provider: event.provider,
            model: event.model,
            outcome: "answered",
            tokens: event.usage.inputTokens + event.usage.outputTokens,
            costUsd: event.costUsd,
          });
          update((r) => ({
            ...r,
            meta: { ...r.meta!, status: "done", usage: event.usage, usageEstimated: event.usageEstimated, costUsd: event.costUsd },
          }));
        }
      }
    } catch (e) {
      if (isAbortError(e)) {
        update((r) => ({ ...r, meta: { ...r.meta!, status: "stopped" } }));
      } else {
        const message =
          e instanceof NoModelAvailableError || e instanceof ProviderError ? e.message : "Something went wrong. Please try again.";
        const retryAt = e instanceof NoModelAvailableError ? e.retryAt : undefined;
        update((r) => ({ ...r, meta: { ...r.meta!, status: "error", error: message, retryAt } }));
        if (!(e instanceof NoModelAvailableError || e instanceof ProviderError)) console.error(e);
      }
    } finally {
      abortRef.current = null;
      setPendingPaid(null);
      quotaStore.set(tracker.getState());
      spendStore.set(spend.getState());
      if (activity.length > 0) activityStore.set((log) => activity.reduce((acc, e) => addActivity(acc, e), log));
      chatStore.set((prev) => [...prev, reply]);
      setLive(null);
    }
  }, []);

  const stop = useCallback(() => abortRef.current?.abort(), []);

  const clear = useCallback(() => {
    if (!abortRef.current) chatStore.set([]);
  }, []);

  return { live, pendingPaid, send, stop, clear, busy: live !== null };
}
