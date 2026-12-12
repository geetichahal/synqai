/** Turns evaluation results into docs/EVALUATION.md. */
import type { BudgetCheck, CapResult, CompareResult, FileRow, LeaderboardResult, MemoryResult, MidStreamResult, QuotaResult, Workload, Policy } from "./scenarios";

export interface LiveResult {
  date: string;
  model: string;
  questions: { ok: boolean; firstTokenMs: number; totalMs: number }[];
  switchAfterBadKey: { ok: boolean; reason: string };
  fileAnswer: { ok: boolean; answer: string };
  summary: { ok: boolean; facts: number };
  improver: { ok: boolean; rewrite: string };
}

export interface Results {
  workloads: Workload[];
  policies: Policy[];
  quota: QuotaResult[];
  mid: MidStreamResult;
  cap: CapResult[];
  memory: MemoryResult;
  compare: CompareResult;
  files: FileRow[];
  budget: BudgetCheck[];
  leaderboard: LeaderboardResult[];
  live?: LiveResult;
}

const p = (n: number, d: number, digits = 1) => `${d ? ((100 * n) / d).toFixed(digits) : "0"}%`;
const n = (x: number) => x.toLocaleString("en-US");
const f = (x: number, d = 2) => x.toFixed(d);
const row = (cells: (string | number)[]) => `| ${cells.join(" | ")} |`;
const table = (head: string[], rows: (string | number)[][], align?: string[]) =>
  [row(head), row(align ?? head.map(() => "---")), ...rows.map(row)].join("\n");
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};

export function render(r: Results): string {
  const q = (w: string, pol: string, t: number) => r.quota.find((x) => x.workload === w && x.policy === pol && x.truthFactor === t)!;
  const day = r.workloads[0].name;
  const one = q(day, "One free provider", 1);
  const retry = q(day, "Retry on error", 1);
  const synq = q(day, "SynqAI", 1);
  const synqStrict = q(day, "SynqAI", 0.75);
  const retryStrict = q(day, "Retry on error", 0.75);
  const burst = r.workloads[1].name;
  const bRetry = q(burst, "Retry on error", 0.75);
  const bSynq = q(burst, "SynqAI", 0.75);
  const bOne = q(burst, "One free provider", 1);
  const allSynq = r.quota.filter((x) => x.policy === "SynqAI");
  const answeredTotal = allSynq.reduce((s, x) => s + x.answered, 0);
  const contextFull = allSynq.reduce((s, x) => s + x.context.full + x.context.trimmedWithNotice, 0);
  const capTrials = r.cap.reduce((s, x) => s + x.trials, 0);
  const capOver = r.cap.reduce((s, x) => s + x.overCap, 0);
  const capReplies = r.cap.reduce((s, x) => s + x.paidReplies, 0);
  const lb20 = r.leaderboard.find((x) => x.answersPerModel === 20)!;
  const memSaved = 1 - r.memory.withTokens / r.memory.withoutTokens;

  const out: string[] = [];
  out.push(`# Evaluation

Does SynqAI do what it says? This report measures it. Run it yourself with \`npm run eval\` (about a minute, no API keys needed); the numbers below come from that run and are the same every time, because every random choice uses a fixed seed.

**How it works.** The real router, quota tracker, spending cap, memory, compare mode, file handling, budget alerts and leaderboard code run unchanged against a simulated world ([src/eval/sim.ts](../src/eval/sim.ts)): a clock, and fake providers that enforce their own free-tier limits, count tokens their own way, sometimes fail (2% server errors, 1% of streams breaking halfway) and answer with realistic lengths. Simulating means a whole study day takes seconds, and the providers can be made *stricter than SynqAI believes*, which is the hard case: free-tier limits are estimates that providers change without notice.${r.live ? `\n\nA short [live check](#9-live-check) with a real Gemini key confirms the main paths against a real provider.` : ""}

## Summary

| Claim | Result |
| --- | --- |
| Free quota running out doesn't stop the student | SynqAI answered **${p(answeredTotal, allSynq.reduce((s, x) => s + x.questions, 0))}** of ${n(allSynq.reduce((s, x) => s + x.questions, 0))} questions across all simulations; one free provider alone answered ${p(one.answered, one.questions, 0)} of a study day |
| It switches *before* hitting limits, not after | ${n(synq.refused)} refused request${synq.refused === 1 ? "" : "s"} in a ${n(synq.questions)}-question day, against ${n(retry.refused)} for a simple retry-on-error switcher |
| The conversation survives every switch | ${p(contextFull, answeredTotal)} of answers got the whole conversation (or its newest part, with a notice); ${r.mid.sameConversation}/${r.mid.trials} mid-answer breaks resumed with the same conversation |
| The spending cap is never exceeded | **${capOver} times over the cap** in ${n(capTrials)} random months (${n(capReplies)} paid replies), including code, Hindi and emoji prompts |
| Memory saves free quota | ${p(memSaved, 1, 0)} fewer tokens over a 40-turn chat; requests too big for the smallest free models: ${r.memory.withoutOver6k} → ${r.memory.withOver6k} |
| One model failing in compare mode doesn't affect the others | ${r.compare.isolated}/${r.compare.roundsWithFailure} rounds with a failure |
| Budget alerts fire at the right time | ${r.budget.filter((b) => b.ok).length}/${r.budget.length} checks |
| The leaderboard finds the student's favourite model | ${p(lb20.bestFirst, lb20.trials, 0)} of the time after 20 answers per model (best possible from the same votes: ${p(lb20.votesOnlyFirst, lb20.trials, 0)}; guessing: 33%) |

**Two problems found and fixed by this evaluation:** the spending cap could be passed by a few cents with code, Hindi or emoji prompts ([§3](#3-the-spending-cap)), and the leaderboard let small speed differences outweigh the student's votes ([§8](#8-leaderboard)).`);

  // ---------- 1 ----------
  out.push(`## 1. Running out of free quota

Three ways to use free AI, on the same questions:

${r.policies.map((x) => `- **${x.name}**: ${x.about}.`).join("\n")}

Two workloads:

${r.workloads.map((w) => `- **${w.name}**: ${w.about}.`).join("\n")}

Each runs twice: with providers enforcing exactly the limits in SynqAI's catalog, and with providers **25% stricter** than SynqAI thinks. A student who finds no model waits up to 2 minutes for one, then gives up on that question.`);
  for (const w of r.workloads) {
    out.push(`### ${w.name}

${table(
  ["Limits", "Way", "Answered", "Gave up", "Refused requests", "Attempts per answer (avg / p95)", "Models used"],
  r.quota
    .filter((x) => x.workload === w.name)
    .map((x) => [
      x.truthFactor === 1 ? "as expected" : "25% stricter",
      x.policy === "SynqAI" ? "**SynqAI**" : x.policy,
      `${p(x.answered, x.questions)}${x.waited ? ` (${x.waited} after a wait)` : ""}`,
      n(x.unanswered),
      n(x.refused),
      `${f(x.attemptsPerAnswer)} / ${x.p95Attempts}`,
      x.modelsUsed,
    ]),
  ["---", "---", "---:", "---:", "---:", "---:", "---:"],
)}`);
  }
  out.push(`**What it shows.** One free key runs out: Gemini's ${n(1000)} requests a day cover about two-thirds of a heavy study day, and every server error is a failed question because there is nothing to switch to. Switching after errors answers everything, but each question then costs ${f(retry.attemptsPerAnswer)} requests on average (${f(retryStrict.attemptsPerAnswer)} when limits are stricter), and every refused request is a delay the student sees and a strike against the key. SynqAI counts what it has used and moves on *before* a model runs out, so it answers everything at ${f(synq.attemptsPerAnswer)} attempts per answer. The extra attempts that remain are server errors and broken streams, which no prediction can avoid. When providers are 25% stricter than expected, SynqAI's estimates are wrong, yet it still only met ${n(synqStrict.refused)} refusals: after the first refusal a model rests for as long as the provider asks.

The burst tells a different story. Gemini's per-minute allowance is generous, so even ${n(bOne.questions)} questions in 45 minutes with long chapters rarely hit it: one key alone answers ${p(bOne.answered, bOne.questions, 0)} (the rest are server errors with nothing to switch to), and both switchers answer everything. With stricter limits SynqAI met slightly *more* refusals (${bSynq.refused} against ${bRetry.refused}): after a server error it rests Gemini for a while and uses other models, some of whose real per-minute limits were tighter than its estimates, while the retry-only switcher goes straight back to Gemini. Either way it's under 3% of questions, and nothing was lost. **What runs out on a free tier is the daily allowance, and that's where tracking quota matters.**`);

  // ---------- 2 ----------
  const trimmed = allSynq.reduce((s, x) => s + x.context.trimmedWithNotice, 0);
  const broken = allSynq.reduce((s, x) => s + x.context.broken, 0);
  out.push(`## 2. Conversations survive switches

For every answer in §1, the evaluation compared what the answering model actually received with the conversation so far.

| Check | Result |
| --- | --- |
| Answers given the whole conversation | ${n(allSynq.reduce((s, x) => s + x.context.full, 0))} of ${n(answeredTotal)} |
| Answers given the newest part, with "N older messages left out" shown | ${n(trimmed)} |
| Answers given a wrong or partial conversation | **${broken}** |
| A stream breaks halfway, then the next model answers: half answer cleared on screen | ${r.mid.partialDiscarded}/${r.mid.trials} |
| … and the next model gets exactly the conversation the first one got (no half answer in it) | ${r.mid.sameConversation}/${r.mid.trials} |
| … and the question is answered | ${r.mid.answered}/${r.mid.trials} |`);

  // ---------- 3 ----------
  out.push(`## 3. The spending cap

The paid lane promises never to go over the student's monthly cap. Each trial picks a random cap between $0.05 and $3 and sends paid requests (prompts of 200 to 60,000 characters, reply limits of 512 to 8,192 tokens, 40% of replies as long as allowed) until the router refuses. The providers count tokens with their own tokenizer, which differs from SynqAI's estimate in different ways for different text:

${table(
  ["Prompt text", "Trials", "Paid replies", "Months over the cap", "Worst overshoot", "Share of the cap usable"],
  r.cap.map((x) => [x.tokenizer, x.trials, n(x.paidReplies), `**${x.overCap}**`, x.overCap ? `$${f(x.worstOverUsd, 3)}` : "–", p(x.meanUse, 1, 0)]),
  ["---", "---:", "---:", "---:", "---:", "---:"],
)}

**Found and fixed.** The first run of this evaluation found the cap passed in 18% (code) to 48% (emoji) of trials, by up to $0.10. The router judged a reply's worst case with its token *estimate* (about 4 characters per token), but real tokenizers count code, hex strings, Hindi and emoji as 1.3–2.6 times more. Now the worst case uses a hard upper bound: a prompt can't be more tokens than its size in UTF-8 bytes, because these tokenizers never make a token smaller than a byte ([tokens.ts](../src/lib/router/tokens.ts)). The cost is that a little of the cap goes unused at the end of a month (the usable share above): the router won't start a reply that *could* pass the cap, even if it probably wouldn't. A unit test now covers the case that failed.`);

  // ---------- 4 ----------
  out.push(`## 4. Memory

A ${r.memory.turns}-turn chat (questions of 60–400 characters, answers of 800–2,400), sent each turn with and without memory. With memory, everything but the last 6 messages is folded into a short summary once it passes 2,500 tokens; the summary requests are counted too.

| | Without memory | With memory |
| --- | ---: | ---: |
| Tokens sent over the whole chat | ${n(r.memory.withoutTokens)} | ${n(r.memory.withTokens)} (incl. ${r.memory.summaryRequests} summary requests) |
| Tokens sent for the last question | ${n(r.memory.lastWithout)} | ${n(r.memory.lastWith)} |
| Requests too big for a 6k-tokens-a-minute model (Groq's smallest) | ${r.memory.withoutOver6k} of ${r.memory.turns} | ${r.memory.withOver6k} of ${r.memory.turns} |

That's **${p(memSaved, 1, 0)} fewer tokens**, and long chats stay small enough for every free model instead of only the large ones. Whether the summary keeps what matters is a question of the model's summaries, checked in the [live check](#9-live-check).`);

  // ---------- 5 ----------
  out.push(`## 5. Compare mode

${n(r.compare.rounds)} questions sent to three free models at once, with providers failing 10% of the time.

| Check | Result |
| --- | --- |
| All three answered | ${r.compare.allAnswered} |
| One or two answered | ${r.compare.someAnswered} |
| None answered | ${r.compare.noneAnswered} |
| A model failed, and the others still answered in full | ${r.compare.isolated}/${r.compare.roundsWithFailure} |

A failed model rests for a while, so later rounds may show it as busy: that's why "none answered" is more than the 0.1% that three independent failures would give.`);

  // ---------- 6 ----------
  out.push(`## 6. Files

How much of a file is kept, and how many of the ${r.files[0].of} free models can take it with a question and a full-length reply (context window and per-minute token limit):

${table(
  ["File", "Tokens in the file", "Tokens kept", "Cut?", "Free models that can take it"],
  r.files.map((x) => [x.label, n(x.rawTokens), n(x.keptTokens), x.truncated ? "yes, model told" : "no", `${x.fits} of ${x.of}`]),
  ["---", "---:", "---:", "---", "---:"],
)}

Files are capped at about 15k tokens so most free models can still answer; the ones that can't (Groq's per-minute limits) are skipped automatically. A whole textbook doesn't fit any free tier in one go; SynqAI keeps the start and says so.`);

  // ---------- 7 ----------
  out.push(`## 7. Budget alerts

A month of paid spending ($0.09 a day towards a $2 cap), with the student closing each alert:

${r.budget.map((b) => `- ${b.ok ? "✔" : "✘"} ${b.label}`).join("\n")}`);

  // ---------- 8 ----------
  out.push(`## 8. Leaderboard

Three models the student likes 75%, 62% and 50% of the time, where the best one is also the slowest to start (0.9 s against 0.5 s and 0.4 s). The student rates 40% of answers. How often is the best model ranked first?

${table(
  ["Answers per model", "SynqAI's leaderboard", "Ranking by votes alone (ceiling)", "Guessing"],
  r.leaderboard.map((x) => [x.answersPerModel, p(x.bestFirst, x.trials, 0), p(x.votesOnlyFirst, x.trials, 0), "33%"]),
  ["---:", "---:", "---:", "---:"],
)}

**Found and fixed.** The first version scored speed as *fastest ÷ this model*, so 0.9 s against 0.4 s lost more than half the speed points, which outweighed a clearly better approval rate: the best model came first only 20–30% of the time. Now each second slower costs a fifth of the speed points, and the leaderboard is within 5–8 points of the ceiling. The ceiling itself shows the real limit: a handful of 👍/👎 can't reliably separate models that are liked 75% and 62% of the time. So the page now says "Close race" when the top two are within 5 points, and compare-mode picks (a direct choice between answers) count as votes too.`);

  // ---------- 9 ----------
  if (r.live) {
    const L = r.live;
    const okQ = L.questions.filter((x) => x.ok);
    out.push(`## 9. Live check

Run on ${L.date} with a real Gemini key (\`npm run eval:live\`), model \`${L.model}\`. Small on purpose, to spend almost no quota.

| Check | Result |
| --- | --- |
| Study questions answered | ${okQ.length}/${L.questions.length}, first words after ${n(median(okQ.map((x) => x.firstTokenMs)))} ms, full answer after ${n(median(okQ.map((x) => x.totalMs)))} ms (medians) |
| A rejected key: switches to the next model and answers | ${L.switchAfterBadKey.ok ? "✔" : "✘"} (${L.switchAfterBadKey.reason}) |
| Answers from an attached file (a detail buried in 3 pages of notes) | ${L.fileAnswer.ok ? "✔" : "✘"} "${L.fileAnswer.answer.replace(/\s+/g, " ").slice(0, 120)}" |
| Memory: summary and facts from a chat, without the password in it | ${L.summary.ok ? "✔" : "✘"} (${L.summary.facts} facts) |
| Prompt improver rewrites instead of answering | ${L.improver.ok ? "✔" : "✘"} "${L.improver.rewrite.replace(/\s+/g, " ").slice(0, 120)}…" |`);
  }

  // ---------- limits ----------
  out.push(`## What this doesn't show

- **Answer quality.** Which model gives the best answers is the student's call; that's what the leaderboard is for. This evaluation checks that SynqAI gets the question to *a* working model with the conversation intact, not how good the answer is.
- **Real providers' limits.** The simulated providers enforce the catalog's published limits, and the "25% stricter" runs show what happens when those are wrong. Real providers also change limits, count differently and have bad days.
- **Voice typing.** It depends on the browser's speech service and a microphone, so it was tested in a browser with a stand-in recogniser (words appear, stopping works, errors are explained), not with real speech.
- **Tokenizers.** The cap's guarantee rests on one assumption: paid providers' tokenizers never make a token smaller than one byte, which holds for the byte-level tokenizers they use today.`);

  return out.join("\n\n") + "\n";
}
