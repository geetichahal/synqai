"use client";
/**
 * Runs the router in the browser and turns its events into chat messages.
 *
 * The reply being written lives in React state (`live`) and is saved to
 * storage only when it finishes, instead of one storage write per word.
 */
import { useCallback, useRef, useState } from "react";
import { CATALOG } from "../providers/catalog";
import { ProviderError, type ProviderErrorKind } from "../providers/errors";
import { createAdapter } from "../providers/index";
import { applyLimitOverrides, unavailableModels } from "../providers/overrides";
import { isAbortError } from "../providers/sse";
import type { ChatMessage, ProviderConfig, ProviderId } from "../providers/types";
import { buildConversation, buildSummaryRequest, EMPTY_MEMORY, mergeNotes, messagesToFold, parseSummary, type MemoryState } from "../memory/memory";
import { addActivity, type ActivityEntry } from "../quota/dashboard";
import { DEFAULT_FILE_QUESTION, fitFiles, type FileText } from "../files/files";
import { addRuns, outcomeOf, pickWinner, rateRun, speedOf, topicOf, type RunRecord } from "../leaderboard/leaderboard";
import { QuotaTracker } from "../quota/tracker";
import { SpendTracker } from "../router/cost";
import { completeOrder } from "../router/order";
import { compare } from "../router/compare";
import { NoModelAvailableError, route, type ModelRef, type PaidOffer } from "../router/router";
import { relayFetch } from "../relay";
import { chatMessages, chatStore, ensureCurrentChat, memoryFor, newChat, setChatBusy, setSummary } from "./chats";
import { activityStore, runsStore, memoryStore, checksStore, keysStore, limitsStore, quotaStore, settingsStore, spendStore, type UiMessage } from "./store";

export const SYSTEM_PROMPT =
  "You are SynqAI, a helpful study assistant for students. Answer clearly and accurately. Use Markdown for structure and code.";

export interface PendingPaid {
  offer: PaidOffer;
  answer: (yes: boolean) => void;
}

const newId = () => crypto.randomUUID();

/** Messages that count as conversation: the student's, and answers that finished. */
export function finishedMessages(history: UiMessage[]): UiMessage[] {
  return history.filter((m) => m.role === "user" || (m.meta?.status === "done" && m.content));
}

/** Builds the conversation sent to the model, with memory (saved notes and the chat summary) when on. */
export function toChatMessages(history: UiMessage[], memory: MemoryState = { ...EMPTY_MEMORY, enabled: false }): ChatMessage[] {
  return buildConversation(SYSTEM_PROMPT, finishedMessages(history), memory).messages;
}

/**
 * If older messages are big enough, folds them into the chat summary (and
 * picks up lasting facts as notes) with one free request. Runs before the
 * question is sent, with the same quota tracker, so counts stay right.
 * On any failure the chat simply sends the full history as before.
 */
async function updateMemory(
  chatId: string,
  history: UiMessage[],
  deps: { tracker: QuotaTracker; spend: SpendTracker; catalog: ProviderConfig[]; signal: AbortSignal },
  log: ActivityEntry[],
): Promise<void> {
  const memory = memoryFor(memoryStore.get(), chatId);
  const fold = messagesToFold(finishedMessages(history), memory);
  if (!fold) return;
  const settings = settingsStore.get();
  let text = "";
  try {
    for await (const event of route(
      buildSummaryRequest(memory.summary?.text, fold, memory.notes),
      {
        keys: keysStore.get(),
        order: completeOrder(settings.order, deps.catalog),
        disabled: [...settings.disabled, ...unavailableModels(deps.catalog, checksStore.get())],
        maxOutputTokens: 800,
        signal: deps.signal,
      },
      { tracker: deps.tracker, spend: deps.spend, catalog: deps.catalog, createAdapter: (id) => createAdapter(id, relayFetch) },
    )) {
      if (event.type === "text") text += event.text;
      else if (event.type === "fallback") text = "";
      else if (event.type === "done") {
        log.push({ t: Date.now(), provider: event.provider, model: event.model, outcome: "answered", tokens: event.usage.inputTokens + event.usage.outputTokens });
      }
    }
  } catch (e) {
    if (isAbortError(e)) throw e;
    return; // no free model for the summary right now: send the full history
  }
  const result = parseSummary(text);
  if (!result) return;
  memoryStore.set((m) => ({ ...m, notes: mergeNotes(m.notes, result.facts, Date.now(), newId) }));
  // The summary belongs to this conversation; the notes are about the student, so they're shared.
  setSummary(chatId, (prev) => ({
    text: result.summary,
    coveredUntil: fold.at(-1)!.id,
    messages: (prev?.messages ?? 0) + fold.length,
    updatedAt: Date.now(),
  }));
}

export function useChat() {
  const [live, setLive] = useState<UiMessage | null>(null);
  const [pendingPaid, setPendingPaid] = useState<PendingPaid | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  /** Sends a question. With `compareWith` (2–3 free models), every one of them answers side by side. */
  const send = useCallback(async (text: string, compareWith?: ModelRef[], files?: FileText[]) => {
    const attached = files?.length ? fitFiles(files) : undefined;
    const content = text.trim() || (attached ? DEFAULT_FILE_QUESTION : "");
    if (!content || abortRef.current) return;

    const userMessage: UiMessage = { id: newId(), role: "user", content, createdAt: Date.now(), ...(attached ? { files: attached } : {}) };
    // Bound to this conversation: the answer lands here even if the student opens another page meanwhile.
    const chatId = ensureCurrentChat();
    const conversationStore = chatMessages(chatId);
    conversationStore.set((prev) => [...prev, userMessage]);
    const history = conversationStore.get();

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
    setChatBusy(true);
    const catalog = applyLimitOverrides(CATALOG, limitsStore.get());
    const tracker = new QuotaTracker({ state: quotaStore.get() ?? undefined, catalog });
    const spend = new SpendTracker({ state: spendStore.get() ?? undefined });
    const settings = settingsStore.get();
    const activity: ActivityEntry[] = [];
    // For the leaderboard: one record per answer or failure.
    const runs: RunRecord[] = [];
    const topic = topicOf(content);
    const failed = (provider: ProviderId, model: string, kind: ProviderErrorKind, round?: string) => {
      const outcome = outcomeOf(kind);
      if (outcome) runs.push({ id: `${reply.id}:x${runs.length}`, t: Date.now(), provider, model, topic, outcome, ...(round ? { round } : {}) });
    };
    let attemptStart = started;
    let firstAt: number | undefined;
    const startByIndex: (number | undefined)[] = [];
    const firstAtByIndex: (number | undefined)[] = [];

    try {
      if (messagesToFold(finishedMessages(history), memoryFor(memoryStore.get(), chatId))) {
        update((r) => ({ ...r, meta: { ...r.meta!, remembering: true } }));
        await updateMemory(chatId, history, { tracker, spend, catalog, signal: controller.signal }, activity);
        update((r) => ({ ...r, meta: { ...r.meta!, remembering: false } }));
      }
      const memory = memoryFor(memoryStore.get(), chatId);
      const conversation = buildConversation(SYSTEM_PROMPT, finishedMessages(history), memory);
      if (memory.enabled && (conversation.use.notes > 0 || conversation.use.summarized > 0)) {
        update((r) => ({ ...r, meta: { ...r.meta!, memory: conversation.use } }));
      }
      if (compareWith) {
        const setAnswer = (i: number, change: (a: NonNullable<UiMessage["compare"]>[number]) => NonNullable<UiMessage["compare"]>[number]) =>
          update((r) => ({ ...r, compare: r.compare!.map((a, k) => (k === i ? change(a) : a)) }));
        for await (const event of compare(
          conversation.messages,
          compareWith,
          {
            keys: keysStore.get(),
            disabled: [...settings.disabled, ...unavailableModels(catalog, checksStore.get())],
            signal: controller.signal,
            identify: true,
          },
          { tracker, spend, catalog, createAdapter: (id) => createAdapter(id, relayFetch) },
        )) {
          const i = event.index;
          if (event.type === "attempt") startByIndex[i] = Date.now();
          else if (event.type === "text") {
            firstAtByIndex[i] ??= Date.now();
            setAnswer(i, (a) => ({ ...a, content: a.content + event.text }));
          } else if (event.type === "error") {
            if (event.kind) failed(compareWith[i].provider, compareWith[i].model, event.kind, reply.id);
            setAnswer(i, (a) => ({ ...a, status: "error", error: event.message, retryAt: event.retryAt }));
          } else if (event.type === "done") {
            runs.push({
              id: `${reply.id}:${i}`,
              t: Date.now(),
              provider: event.provider,
              model: event.model,
              topic,
              outcome: "answered",
              round: reply.id,
              ...speedOf({ start: startByIndex[i] ?? started, first: firstAtByIndex[i], end: Date.now(), outputTokens: event.usage.outputTokens }),
            });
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
        conversation.messages,
        {
          keys: keysStore.get(),
          mode: settings.mode,
          paid: settings.paid,
          // Models switched off by the student, plus ones their key can't use.
          disabled: [...settings.disabled, ...unavailableModels(catalog, checksStore.get())],
          order: completeOrder(settings.order, catalog),
          signal: controller.signal,
          identify: true,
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
          attemptStart = Date.now();
          firstAt = undefined;
          update((r) => ({
            ...r,
            meta: { ...r.meta!, provider: event.provider, model: event.model, lane: event.lane, droppedMessages: event.droppedMessages },
          }));
        } else if (event.type === "text") {
          firstAt ??= Date.now();
          update((r) => ({ ...r, content: r.content + event.text }));
        } else if (event.type === "fallback") {
          activity.push({ t: Date.now(), provider: event.provider, model: event.model, outcome: "switched", reason: event.reason });
          failed(event.provider, event.model, event.kind);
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
          runs.push({
            id: reply.id,
            t: Date.now(),
            provider: event.provider,
            model: event.model,
            topic,
            outcome: "answered",
            ...speedOf({ start: attemptStart, first: firstAt, end: Date.now(), outputTokens: event.usage.outputTokens }),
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
        // A locked model's failure isn't a fallback event, so record it here.
        if (e instanceof ProviderError && reply.meta?.provider && reply.meta.model) failed(reply.meta.provider, reply.meta.model, e.kind);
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
      if (runs.length > 0) runsStore.set((log) => addRuns(log, runs));
      if (activity.length > 0) activityStore.set((log) => activity.reduce((acc, e) => addActivity(acc, e), log));
      conversationStore.set((prev) => [...prev, reply]);
      setLive(null);
      setChatBusy(false);
    }
  }, []);

  const stop = useCallback(() => abortRef.current?.abort(), []);

  /** "Continue with this one": later questions build on the chosen compare answer. */
  const choose = useCallback((messageId: string, index: number) => {
    // Choosing on purpose is a vote for that answer on the leaderboard.
    runsStore.set((log) => pickWinner(log, messageId, `${messageId}:${index}`));
    chatStore.set((prev) =>
      prev.map((m) =>
        m.id === messageId && m.compare?.[index]?.status === "done"
          ? { ...m, chosen: index, content: m.compare[index].content, meta: { ...m.meta!, status: "done", error: undefined } }
          : m,
      ),
    );
  }, []);

  /** 👍 / 👎 on an answer (index: which compare answer). The same vote again removes it. */
  const rate = useCallback((messageId: string, index: number | undefined, value: 1 | -1) => {
    const message = chatStore.get().find((m) => m.id === messageId);
    if (!message) return;
    const current = index === undefined ? message.meta?.rating : message.compare?.[index]?.rating;
    const next = current === value ? undefined : value;
    runsStore.set((log) => rateRun(log, index === undefined ? messageId : `${messageId}:${index}`, next));
    chatStore.set((prev) =>
      prev.map((m) => {
        if (m.id !== messageId) return m;
        if (index === undefined) return { ...m, meta: { ...m.meta!, rating: next } };
        return { ...m, compare: m.compare!.map((a, k) => (k === index ? { ...a, rating: next } : a)) };
      }),
    );
  }, []);

  /** "New chat": the current conversation stays in the history; the screen starts fresh. */
  const clear = useCallback(() => {
    if (abortRef.current) return;
    newChat();
  }, []);

  return { live, pendingPaid, send, stop, choose, rate, clear, busy: live !== null };
}
