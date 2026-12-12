# Evaluation

Does SynqAI do what it says? This report measures it. Run it yourself with `npm run eval` (about a minute, no API keys needed); the numbers below come from that run and are the same every time, because every random choice uses a fixed seed.

**How it works.** The real router, quota tracker, spending cap, memory, compare mode, file handling, budget alerts and leaderboard code run unchanged against a simulated world ([src/eval/sim.ts](../src/eval/sim.ts)): a clock, and fake providers that enforce their own free-tier limits, count tokens their own way, sometimes fail (2% server errors, 1% of streams breaking halfway) and answer with realistic lengths. Simulating means a whole study day takes seconds, and the providers can be made *stricter than SynqAI believes*, which is the hard case: free-tier limits are estimates that providers change without notice.

A short [live check](#9-live-check) with a real Gemini key confirms the main paths against a real provider.

## Summary

| Claim | Result |
| --- | --- |
| Free quota running out doesn't stop the student | SynqAI answered **100.0%** of 3,730 questions across all simulations; one free provider alone answered 68% of a study day |
| It switches *before* hitting limits, not after | 1 refused request in a 1,451-question day, against 1,187 for a simple retry-on-error switcher |
| The conversation survives every switch | 100.0% of answers got the whole conversation (or its newest part, with a notice); 200/200 mid-answer breaks resumed with the same conversation |
| The spending cap is never exceeded | **0 times over the cap** in 500 random months (36,582 paid replies), including code, Hindi and emoji prompts |
| Memory saves free quota | 64% fewer tokens over a 40-turn chat; requests too big for the smallest free models: 29 → 0 |
| One model failing in compare mode doesn't affect the others | 145/145 rounds with a failure |
| Budget alerts fire at the right time | 4/4 checks |
| The leaderboard finds the student's favourite model | 58% of the time after 20 answers per model (best possible from the same votes: 63%; guessing: 33%) |

**Two problems found and fixed by this evaluation:** the spending cap could be passed by a few cents with code, Hindi or emoji prompts ([§3](#3-the-spending-cap)), and the leaderboard let small speed differences outweigh the student's votes ([§8](#8-leaderboard)).

## 1. Running out of free quota

Three ways to use free AI, on the same questions:

- **One free provider**: Only a Gemini key, no switching (what a student does today).
- **Retry on error**: All six free keys, switches only after a provider refuses (no quota tracking).
- **SynqAI**: All six free keys, predicts limits and switches before hitting them.

Two workloads:

- **Study day**: 14 hours, a question every 15–55 s (≈ 1,450 questions), conversations of 3–12 turns, 10% opening with pasted notes (2–6k tokens).
- **Exam-eve burst**: 45 minutes, a question every 3–10 s (≈ 410 questions), 60% of conversations opening with a long chapter (10–20k tokens), to test per-minute limits.

Each runs twice: with providers enforcing exactly the limits in SynqAI's catalog, and with providers **25% stricter** than SynqAI thinks. A student who finds no model waits up to 2 minutes for one, then gives up on that question.

### Study day

| Limits | Way | Answered | Gave up | Refused requests | Attempts per answer (avg / p95) | Models used |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| as expected | One free provider | 68.4% (15 after a wait) | 459 | 1 | 1.00 / 1 | 1 |
| as expected | Retry on error | 100.0% | 0 | 1,187 | 1.85 / 4 | 6 |
| as expected | **SynqAI** | 100.0% | 0 | 1 | 1.03 / 1 | 6 |
| 25% stricter | One free provider | 51.4% (8 after a wait) | 705 | 1 | 1.00 / 1 | 1 |
| 25% stricter | Retry on error | 100.0% | 0 | 2,423 | 2.70 / 6 | 7 |
| 25% stricter | **SynqAI** | 100.0% | 0 | 7 | 1.04 / 1 | 8 |

### Exam-eve burst

| Limits | Way | Answered | Gave up | Refused requests | Attempts per answer (avg / p95) | Models used |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| as expected | One free provider | 96.9% (13 after a wait) | 13 | 0 | 1.00 / 1 | 1 |
| as expected | Retry on error | 100.0% | 0 | 1 | 1.04 / 1 | 3 |
| as expected | **SynqAI** | 100.0% | 0 | 0 | 1.03 / 1 | 5 |
| 25% stricter | One free provider | 96.4% (15 after a wait) | 15 | 2 | 1.00 / 1 | 1 |
| 25% stricter | Retry on error | 100.0% | 0 | 6 | 1.05 / 2 | 3 |
| 25% stricter | **SynqAI** | 100.0% | 0 | 9 | 1.07 / 2 | 8 |

**What it shows.** One free key runs out: Gemini's 1,000 requests a day cover about two-thirds of a heavy study day, and every server error is a failed question because there is nothing to switch to. Switching after errors answers everything, but each question then costs 1.85 requests on average (2.70 when limits are stricter), and every refused request is a delay the student sees and a strike against the key. SynqAI counts what it has used and moves on *before* a model runs out, so it answers everything at 1.03 attempts per answer. The extra attempts that remain are server errors and broken streams, which no prediction can avoid. When providers are 25% stricter than expected, SynqAI's estimates are wrong, yet it still only met 7 refusals: after the first refusal a model rests for as long as the provider asks.

The burst tells a different story. Gemini's per-minute allowance is generous, so even 414 questions in 45 minutes with long chapters rarely hit it: one key alone answers 97% (the rest are server errors with nothing to switch to), and both switchers answer everything. With stricter limits SynqAI met slightly *more* refusals (9 against 6): after a server error it rests Gemini for a while and uses other models, some of whose real per-minute limits were tighter than its estimates, while the retry-only switcher goes straight back to Gemini. Either way it's under 3% of questions, and nothing was lost. **What runs out on a free tier is the daily allowance, and that's where tracking quota matters.**

## 2. Conversations survive switches

For every answer in §1, the evaluation compared what the answering model actually received with the conversation so far.

| Check | Result |
| --- | --- |
| Answers given the whole conversation | 3,730 of 3,730 |
| Answers given the newest part, with "N older messages left out" shown | 0 |
| Answers given a wrong or partial conversation | **0** |
| A stream breaks halfway, then the next model answers: half answer cleared on screen | 200/200 |
| … and the next model gets exactly the conversation the first one got (no half answer in it) | 200/200 |
| … and the question is answered | 200/200 |

## 3. The spending cap

The paid lane promises never to go over the student's monthly cap. Each trial picks a random cap between $0.05 and $3 and sends paid requests (prompts of 200 to 60,000 characters, reply limits of 512 to 8,192 tokens, 40% of replies as long as allowed) until the router refuses. The providers count tokens with their own tokenizer, which differs from SynqAI's estimate in different ways for different text:

| Prompt text | Trials | Paid replies | Months over the cap | Worst overshoot | Share of the cap usable |
| --- | ---: | ---: | ---: | ---: | ---: |
| english | 100 | 8,650 | **0** | – | 88% |
| code | 100 | 8,232 | **0** | – | 89% |
| hex | 100 | 7,770 | **0** | – | 90% |
| hindi | 100 | 5,068 | **0** | – | 86% |
| emoji | 100 | 6,862 | **0** | – | 92% |

**Found and fixed.** The first run of this evaluation found the cap passed in 18% (code) to 48% (emoji) of trials, by up to $0.10. The router judged a reply's worst case with its token *estimate* (about 4 characters per token), but real tokenizers count code, hex strings, Hindi and emoji as 1.3–2.6 times more. Now the worst case uses a hard upper bound: a prompt can't be more tokens than its size in UTF-8 bytes, because these tokenizers never make a token smaller than a byte ([tokens.ts](../src/lib/router/tokens.ts)). The cost is that a little of the cap goes unused at the end of a month (the usable share above): the router won't start a reply that *could* pass the cap, even if it probably wouldn't. A unit test now covers the case that failed.

## 4. Memory

A 40-turn chat (questions of 60–400 characters, answers of 800–2,400), sent each turn with and without memory. With memory, everything but the last 6 messages is folded into a short summary once it passes 2,500 tokens; the summary requests are counted too.

| | Without memory | With memory |
| --- | ---: | ---: |
| Tokens sent over the whole chat | 355,966 | 128,023 (incl. 6 summary requests) |
| Tokens sent for the last question | 18,087 | 1,828 |
| Requests too big for a 6k-tokens-a-minute model (Groq's smallest) | 29 of 40 | 0 of 40 |

That's **64% fewer tokens**, and long chats stay small enough for every free model instead of only the large ones. Whether the summary keeps what matters is a question of the model's summaries, checked in the [live check](#9-live-check).

## 5. Compare mode

300 questions sent to three free models at once, with providers failing 10% of the time.

| Check | Result |
| --- | --- |
| All three answered | 155 |
| One or two answered | 141 |
| None answered | 4 |
| A model failed, and the others still answered in full | 145/145 |

A failed model rests for a while, so later rounds may show it as busy: that's why "none answered" is more than the 0.1% that three independent failures would give.

## 6. Files

How much of a file is kept, and how many of the 11 free models can take it with a question and a full-length reply (context window and per-minute token limit):

| File | Tokens in the file | Tokens kept | Cut? | Free models that can take it |
| --- | ---: | ---: | --- | ---: |
| Lecture notes, 5 pages | 3,000 | 3,000 | no | 11 of 11 |
| Textbook chapter, 30 pages | 18,750 | 14,999 | yes, model told | 8 of 11 |
| Full textbook, 300 pages | 187,500 | 15,000 | yes, model told | 8 of 11 |
| Marks sheet CSV, 5,000 rows | 31,950 | 14,998 | yes, model told | 8 of 11 |

Files are capped at about 15k tokens so most free models can still answer; the ones that can't (Groq's per-minute limits) are skipped automatically. A whole textbook doesn't fit any free tier in one go; SynqAI keeps the start and says so.

## 7. Budget alerts

A month of paid spending ($0.09 a day towards a $2 cap), with the student closing each alert:

- ✔ No alert below 80% of the cap
- ✔ The 80% warning shows once, then stays closed
- ✔ A separate alert when the cap is reached
- ✔ Closed alerts come back in a new month

## 8. Leaderboard

Three models the student likes 75%, 62% and 50% of the time, where the best one is also the slowest to start (0.9 s against 0.5 s and 0.4 s). The student rates 40% of answers. How often is the best model ranked first?

| Answers per model | SynqAI's leaderboard | Ranking by votes alone (ceiling) | Guessing |
| ---: | ---: | ---: | ---: |
| 5 | 43% | 48% | 33% |
| 10 | 49% | 54% | 33% |
| 20 | 58% | 63% | 33% |
| 40 | 67% | 75% | 33% |
| 80 | 80% | 87% | 33% |

**Found and fixed.** The first version scored speed as *fastest ÷ this model*, so 0.9 s against 0.4 s lost more than half the speed points, which outweighed a clearly better approval rate: the best model came first only 20–30% of the time. Now each second slower costs a fifth of the speed points, and the leaderboard is within 5–8 points of the ceiling. The ceiling itself shows the real limit: a handful of 👍/👎 can't reliably separate models that are liked 75% and 62% of the time. So the page now says "Close race" when the top two are within 5 points, and compare-mode picks (a direct choice between answers) count as votes too.

## 9. Live check

Run on 2026-12-12 with a real Gemini key (`npm run eval:live`), model `gemini-3.5-flash-lite`. Small on purpose, to spend almost no quota.

| Check | Result |
| --- | --- |
| Study questions answered | 5/5, first words after 455 ms, full answer after 1,016 ms (medians) |
| A rejected key: switches to the next model and answers | ✔ (Groq: API key was rejected, then Gemini answered) |
| Answers from an attached file (a detail buried in 3 pages of notes) | ✔ "Your DBMS end-semester exam is in hall B-204." |
| Memory: summary and facts from a chat, without the password in it | ✔ (2 facts) |
| Prompt improver rewrites instead of answering | ✔ "Could you explain database normalization, specifically the standard normal forms (1NF, 2NF, 3NF, and BCNF)? Please expla…" |

## What this doesn't show

- **Answer quality.** Which model gives the best answers is the student's call; that's what the leaderboard is for. This evaluation checks that SynqAI gets the question to *a* working model with the conversation intact, not how good the answer is.
- **Real providers' limits.** The simulated providers enforce the catalog's published limits, and the "25% stricter" runs show what happens when those are wrong. Real providers also change limits, count differently and have bad days.
- **Voice typing.** It depends on the browser's speech service and a microphone, so it was tested in a browser with a stand-in recogniser (words appear, stopping works, errors are explained), not with real speech.
- **Tokenizers.** The cap's guarantee rests on one assumption: paid providers' tokenizers never make a token smaller than one byte, which holds for the byte-level tokenizers they use today.
