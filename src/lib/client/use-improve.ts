"use client";
/**
 * Runs the prompt improver: one free request through the normal router
 * (never the paid lane), counted in the quota like any other request.
 */
import { useCallback, useRef, useState } from "react";
import { CATALOG } from "../providers/catalog";
import { ProviderError } from "../providers/errors";
import { createAdapter } from "../providers/index";
import { applyLimitOverrides, unavailableModels } from "../providers/overrides";
import { isAbortError } from "../providers/sse";
import type { ProviderId } from "../providers/types";
import { buildImproveMessages, cleanImproved, type ImproveStyle } from "../prompt/optimize";
import { addActivity } from "../quota/dashboard";
import { QuotaTracker } from "../quota/tracker";
import { SpendTracker } from "../router/cost";
import { completeOrder } from "../router/order";
import { NoModelAvailableError, route } from "../router/router";
import { relayFetch } from "../relay";
import { chatStore } from "./chats";
import { activityStore, checksStore, keysStore, limitsStore, quotaStore, settingsStore, spendStore } from "./store";
import { toChatMessages } from "./use-chat";

export type ImproveState =
  | { status: "idle" }
  | { status: "working"; style: ImproveStyle; text: string }
  | { status: "done"; style: ImproveStyle; text: string; provider: ProviderId; model: string }
  | { status: "error"; style: ImproveStyle; message: string };

/** A rewritten prompt is short; this also limits the quota it uses. */
const MAX_OUTPUT_TOKENS = 600;

export function useImprove() {
  const [state, setState] = useState<ImproveState>({ status: "idle" });
  const abortRef = useRef<AbortController | null>(null);

  const improve = useCallback(async (draft: string, style: ImproveStyle) => {
    if (!draft.trim()) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setState({ status: "working", style, text: "" });

    const catalog = applyLimitOverrides(CATALOG, limitsStore.get());
    const tracker = new QuotaTracker({ state: quotaStore.get() ?? undefined, catalog });
    const settings = settingsStore.get();
    let text = "";
    try {
      for await (const event of route(
        buildImproveMessages(draft, style, toChatMessages(chatStore.get())),
        {
          keys: keysStore.get(),
          mode: { type: "auto" }, // even when the chat is locked to one model: any free model can rewrite
          order: completeOrder(settings.order, catalog),
          disabled: [...settings.disabled, ...unavailableModels(catalog, checksStore.get())],
          maxOutputTokens: MAX_OUTPUT_TOKENS,
          signal: controller.signal,
        },
        { tracker, spend: new SpendTracker({ state: spendStore.get() ?? undefined }), catalog, createAdapter: (id) => createAdapter(id, relayFetch) },
      )) {
        if (event.type === "text") {
          text += event.text;
          setState({ status: "working", style, text });
        } else if (event.type === "fallback") {
          text = "";
        } else if (event.type === "done") {
          const cleaned = cleanImproved(text);
          setState(
            cleaned
              ? { status: "done", style, text: cleaned, provider: event.provider, model: event.model }
              : { status: "error", style, message: "The model sent back an empty rewrite. Try again or another style." },
          );
          activityStore.set((log) =>
            addActivity(log, {
              t: Date.now(),
              provider: event.provider,
              model: event.model,
              outcome: "answered",
              tokens: event.usage.inputTokens + event.usage.outputTokens,
            }),
          );
        }
      }
    } catch (e) {
      if (isAbortError(e)) setState({ status: "idle" });
      else {
        const message =
          e instanceof NoModelAvailableError || e instanceof ProviderError ? e.message : "Couldn't improve the prompt. Please try again.";
        setState({ status: "error", style, message });
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      quotaStore.set(tracker.getState());
    }
  }, []);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    setState({ status: "idle" });
  }, []);

  return { state, improve, reset };
}
