/**
 * `npm run eval`: runs every scenario, checks SynqAI's promises, and writes
 * docs/EVALUATION.md. Includes the live check's results if
 * `npm run eval:live` was run before (docs/eval-live.json).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { expect, it } from "vitest";
import { render, type LiveResult, type Results } from "./report";
import { POLICIES, runBudget, runCap, runCompare, runFiles, runLeaderboard, runMemory, runMidStream, runQuota, WORKLOADS } from "./scenarios";
import { TOKENIZERS } from "./sim";

const LIVE = "docs/eval-live.json";

it("evaluates SynqAI and writes docs/EVALUATION.md", async () => {
  const quota = [];
  for (const w of WORKLOADS) for (const t of [1, 0.75]) for (const p of POLICIES) quota.push(await runQuota(w, p, { truthFactor: t, seed: 7 }));
  const cap = [];
  for (const k of Object.keys(TOKENIZERS) as (keyof typeof TOKENIZERS)[]) cap.push(await runCap(k, 100, 11));

  const results: Results = {
    workloads: WORKLOADS,
    policies: POLICIES,
    quota,
    mid: await runMidStream(200, 1),
    cap,
    memory: runMemory(40, 3),
    compare: await runCompare(300, 5),
    files: runFiles(9),
    budget: runBudget(),
    leaderboard: [5, 10, 20, 40, 80].map((n) => runLeaderboard(n, 1000, 13)),
    live: existsSync(LIVE) ? (JSON.parse(readFileSync(LIVE, "utf8")) as LiveResult) : undefined,
  };

  mkdirSync("docs", { recursive: true });
  writeFileSync("docs/EVALUATION.md", render(results));

  // The promises. If one breaks, the run fails (the report is still written, to see why).
  for (const q of quota.filter((x) => x.policy === "SynqAI")) {
    expect(q.answered, `${q.workload}, limits ×${q.truthFactor}: every question answered`).toBe(q.questions);
    expect(q.context.broken, "no answer got a broken conversation").toBe(0);
    expect(q.refused / q.questions, "predicts limits instead of hitting them: under 3% of questions meet a refusal").toBeLessThan(0.03);
  }
  expect(results.mid.sameConversation).toBe(results.mid.trials);
  expect(results.mid.partialDiscarded).toBe(results.mid.trials);
  for (const c of cap) expect(c.overCap, `cap never passed (${c.tokenizer})`).toBe(0);
  expect(results.memory.withTokens).toBeLessThan(results.memory.withoutTokens);
  expect(results.compare.isolated).toBe(results.compare.roundsWithFailure);
  for (const b of results.budget) expect(b.ok, b.label).toBe(true);
  const lb80 = results.leaderboard.at(-1)!;
  expect(lb80.bestFirst / lb80.trials).toBeGreaterThan(0.7);
});
