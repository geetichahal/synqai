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
import { compare } from "../router/compare";
import { NoModelAvailableError, route, type ModelRef, type PaidOffer } from "../router/router";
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

  /** Sends a question. With `compareWith` (2–3 free models), every one of them answers side by side. */
  const send = useCallback(async (text: string, compareWith?: ModelRef[]) => {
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
      ...(compareWith ? { compare: compareWith.map((r) => ({ ...r, content: "", status: "streaming" as const })) } : {}),
    };
    const started = Date.now();
    const finishOrder: number[] = [];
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
      if (compareWith) {
        const setAnswer = (i: number, change: (a: NonNullable<UiMessage["compare"]>[number]) => NonNullable<UiMessage["compare"]>[number]) =>
          update((r) => ({ ...r, compare: r.compare!.map((a, k) => (k === i ? change(a) : a)) }));
        for await (const event of compare(
          toChatMessages(history),
          compareWith,
          {
            keys: keysStore.get(),
            disabled: [...settings.disabled, ...unavailableModels(catalog, checksStore.get())],
            signal: controller.signal,
          },
          { tracker, spend, catalog, createAdapter: (id) => createAdapter(id, relayFetch) },
        )) {
          const i = event.index;
          if (event.type === "text") setAnswer(i, (a) => ({ ...a, content: a.content + event.text }));
          else if (event.type === "error") setAnswer(i, (a) => ({ ...a, status: "error", error: event.message, retryAt: event.retryAt }));
          else if (event.type === "done") {
            finishOrder.push(i);
            setAnswer(i, (a) => ({ ...a, status: "done", usage: event.usage, usageEstimated: event.usageEstimated, ms: Date.now() - started }));
            activity.push({
              t: Date.now(),
              provider: event.provider,
              model: event.model,
              outcome: "answered",
              tokens: event.usage.inputTokens + event.usage.outputTokens,
            });
          }
        }
      } else for await (const event of route(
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
        update((r) => ({
          ...r,
          meta: { ...r.meta!, status: "stopped" },
          compare: r.compare?.map((a) => (a.status === "streaming" ? { ...a, status: "stopped" as const } : a)),
        }));
      } else {
        const message =
          e instanceof NoModelAvailableError || e instanceof ProviderError ? e.message : "Something went wrong. Please try again.";
        const retryAt = e instanceof NoModelAvailableError ? e.retryAt : undefined;
        update((r) => ({ ...r, meta: { ...r.meta!, status: "error", error: message, retryAt } }));
        if (!(e instanceof NoModelAvailableError || e instanceof ProviderError)) console.error(e);
      }
    } finally {
      if (compareWith) {
        // The conversation continues with the first answer that finished; the student can pick another.
        const chosen = finishOrder[0];
        update((r) => ({
          ...r,
          chosen,
          content: chosen === undefined ? "" : r.compare![chosen].content,
          meta: {
            ...r.meta!,
            status: chosen !== undefined ? "done" : r.meta!.status === "stopped" ? "stopped" : "error",
            error: chosen === undefined && r.meta!.status !== "stopped" ? (r.meta!.error ?? "None of the models could answer.") : undefined,
          },
        }));
      }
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

  /** "Continue with this one": later questions build on the chosen compare answer. */
  const choose = useCallback((messageId: string, index: number) => {
    chatStore.set((prev) =>
      prev.map((m) =>
        m.id === messageId && m.compare?.[index]?.status === "done"
          ? { ...m, chosen: index, content: m.compare[index].content, meta: { ...m.meta!, status: "done", error: undefined } }
          : m,
      ),
    );
  }, []);

  const clear = useCallback(() => {
    if (!abortRef.current) chatStore.set([]);
  }, []);

  return { live, pendingPaid, send, stop, choose, clear, busy: live !== null };
}
