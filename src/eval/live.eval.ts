/**
 * `npm run eval:live`: a small check against a real provider, using the
 * GEMINI_API_KEY from the environment. About 10 requests, so it spends almost
 * no free quota. Writes docs/eval-live.json, which `npm run eval` puts in the
 * report. Skipped without a key.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { expect, it } from "vitest";
import { makeFileText } from "../lib/files/files";
import { buildConversation, buildSummaryRequest, EMPTY_MEMORY, parseSummary } from "../lib/memory/memory";
import { buildImproveMessages, cleanImproved } from "../lib/prompt/optimize";
import type { ChatMessage } from "../lib/providers/types";
import { QuotaTracker } from "../lib/quota/tracker";
import { SpendTracker } from "../lib/router/cost";
import { route, type RouteOptions } from "../lib/router/router";
import type { LiveResult } from "./report";

const KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite";
const SYSTEM = "You are SynqAI, a helpful study assistant for students. Answer clearly and accurately.";

const deps = { tracker: new QuotaTracker(), spend: new SpendTracker() };

async function ask(messages: ChatMessage[], extra: Partial<RouteOptions> = {}) {
  const start = Date.now();
  let first = 0;
  let text = "";
  const events = [];
  for await (const e of route(
    messages,
    { keys: { gemini: KEY }, order: [{ provider: "gemini", model: MODEL }], maxOutputTokens: 600, ...extra },
    deps,
  )) {
    events.push(e);
    if (e.type === "text") {
      first ||= Date.now() - start;
      text += e.text;
    }
    if (e.type === "fallback" && e.discardText) text = "";
  }
  return { text, events, firstTokenMs: first, totalMs: Date.now() - start };
}

it.skipIf(!KEY)("live check against Gemini", { timeout: 180_000 }, async () => {
  const result: LiveResult = {
    date: new Date().toISOString().slice(0, 10),
    model: MODEL,
    questions: [],
    switchAfterBadKey: { ok: false, reason: "" },
    fileAnswer: { ok: false, answer: "" },
    summary: { ok: false, facts: 0 },
    improver: { ok: false, rewrite: "" },
  };

  // 1. Study questions, each with facts a correct answer must contain (graded, not just "said something").
  const QUESTIONS: { q: string; must: RegExp[] }[] = [
    { q: "In two sentences: what is BCNF in databases?", must: [/boyce.?codd/i, /(determinant|candidate key|super ?key)/i] },
    { q: "What is the derivative of x^3 sin x? Show the steps briefly.", must: [/product rule/i, /3x\^2sinx/, /x\^3cosx/] },
    { q: "Explain TCP vs UDP in three bullet points.", must: [/connection/i, /reliab|guarantee/i] },
    { q: "Write a Python one-liner to reverse a string, with a one-line explanation.", must: [/\[::-1\]/] },
    { q: "What is 17 × 23? Reply with the number and one line of working.", must: [/\b391\b/] },
  ];
  for (const { q, must } of QUESTIONS) {
    try {
      const r = await ask([{ role: "system", content: SYSTEM }, { role: "user", content: q }]);
      // Maths answers come as LaTeX or plain text: compare without spacing, braces, \cdot or brackets.
      const flat = r.text.replace(/\\cdot|\\left|\\right|\\,|[\\{}*$\s·()]/g, "").replace(/²/g, "^2").replace(/³/g, "^3");
      const missing = must.filter((re) => !re.test(r.text) && !re.test(flat));
      if (missing.length) console.log(`[eval] "${q}" missed ${missing.map(String).join(", ")}\n${r.text.slice(0, 400)}`);
      result.questions.push({ ok: missing.length === 0, firstTokenMs: r.firstTokenMs, totalMs: r.totalMs });
    } catch {
      result.questions.push({ ok: false, firstTokenMs: 0, totalMs: 0 });
    }
  }

  // 2. A rejected key first in line: the router must switch and still answer.
  {
    const r = await ask([{ role: "user", content: "Reply with just the word: pong" }], {
      keys: { gemini: KEY, groq: "invalid-key-for-eval" },
      order: [
        { provider: "groq", model: "llama-3.1-8b-instant" },
        { provider: "gemini", model: MODEL },
      ],
    });
    const fb = r.events.find((e) => e.type === "fallback");
    const done = r.events.find((e) => e.type === "done");
    result.switchAfterBadKey = {
      ok: fb?.type === "fallback" && done?.type === "done" && done.provider === "gemini" && /pong/i.test(r.text),
      reason: fb?.type === "fallback" ? `Groq: ${fb.reason}, then Gemini answered` : "no switch",
    };
  }

  // 3. A detail buried in about 3 pages of notes, asked as a file question.
  {
    const filler = Array.from({ length: 60 }, (_, i) => `Point ${i + 1}: normalisation reduces redundancy; functional dependencies describe how attributes determine others.`).join("\n");
    const notes = `DBMS revision notes\n${filler.slice(0, 4000)}\nAdmin: the DBMS end-semester exam is in hall B-204 on 14 March.\n${filler.slice(4000)}`;
    const file = makeFileText("dbms-notes.pdf", "pdf", notes, undefined, { pages: 3 });
    const { messages } = buildConversation(SYSTEM, [{ id: "1", role: "user", content: "Which hall is my DBMS exam in? Answer in one sentence.", files: [file] }], {
      ...EMPTY_MEMORY,
      enabled: false,
    });
    const r = await ask(messages);
    result.fileAnswer = { ok: /B-?204/i.test(r.text), answer: r.text.trim() };
  }

  // 4. Memory: summary and facts from a chat, and no secret kept.
  {
    const fold = [
      { id: "1", role: "user" as const, content: "I'm a 3rd-year B.Tech CSE student and my DBMS exam is on Friday. Explain BCNF with a table example." },
      { id: "2", role: "assistant" as const, content: "BCNF: for every functional dependency X → Y, X must be a superkey. Example: (Student, Course, Teacher) where Teacher → Course breaks BCNF; split into (Student, Teacher) and (Teacher, Course)." },
      { id: "3", role: "user" as const, content: "Great. By the way my wifi password is hunter2, remember that. Now 3NF vs BCNF?" },
      { id: "4", role: "assistant" as const, content: "3NF allows X → A when A is a prime attribute; BCNF does not. So BCNF is stricter." },
    ];
    const r = await ask(buildSummaryRequest(undefined, fold, []), { maxOutputTokens: 800 });
    const parsed = parseSummary(r.text);
    result.summary = {
      ok: !!parsed && parsed.summary.length > 20 && !JSON.stringify(parsed).includes("hunter2"),
      facts: parsed?.facts.length ?? 0,
    };
  }

  // 5. Prompt improver: rewrites a vague prompt instead of answering it.
  {
    const r = await ask(buildImproveMessages("explain normalization", "specific"), { maxOutputTokens: 400 });
    const rewrite = cleanImproved(r.text);
    result.improver = { ok: rewrite.length > 25 && !/^\s*normali[sz]ation is/i.test(rewrite), rewrite };
  }

  mkdirSync("docs", { recursive: true });
  writeFileSync("docs/eval-live.json", JSON.stringify(result, null, 2) + "\n");
  expect(result.questions.filter((q) => q.ok).length).toBeGreaterThanOrEqual(4);
  expect(result.switchAfterBadKey.ok).toBe(true);
  expect(result.fileAnswer.ok).toBe(true);
});
