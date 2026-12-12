# SynqAI

**Every free AI model, one chat. When one runs out, the next takes over.**

SynqAI is a chat app for students who don't want to pay for AI. You add your own free API keys (Gemini, Groq, Cerebras, NVIDIA, Mistral, OpenRouter), and SynqAI uses them in turn. When one provider's free quota runs out, the conversation continues on the next one, without losing context.

> Work in progress.

## Planned features

- **Automatic switching** between free providers when a rate limit or daily quota is reached, with the conversation carried over and trimmed to fit each model's context window
- **Manual model picker**: stay on *Auto*, or lock the chat to one model
- **Memory across providers**: a running summary of long chats and notes about you, given to whichever model answers; view, edit or clear it all on the Memory page
- **Prompt improver**: rewrite a vague question to be more specific, structured or detailed before sending it, with a gentle hint when a question looks unclear
- **Compare mode**: send the same question to 2 or 3 free models and see their answers side by side, then choose which one the chat continues with
- **Optional paid lane**: OpenAI and Claude keys are used only as a last resort, under a monthly spending cap you set
- **Budget alerts**: a warning when paid spend nears your cap (at 50, 70, 80 or 90%, your choice), and before any paid reply that would push you past it
- **Quota dashboard**: what's left on each provider, and paid spend so far
- **Model leaderboard**: which models work best for *you*, from your own votes, compare picks, failures and speed, overall and for code, maths, writing and everyday questions
- **Guided setup**: steps for each provider, a *Test key* button, and a warning when a key looks like it belongs to a different provider
- **File uploads**: attach PDF, Word (.docx), text or CSV files and ask about them: summaries, explanations, quizzes, or what's in your data
- **Voice typing**: press the mic and speak; your words appear in the message box to check before sending
- **Maths**: formulas render properly (KaTeX), whichever style the model writes them in
- **Three themes**: Midnight, Cloud and Pop
- **Private by design**: your keys and chats stay in your browser
- **Installable**: add it to your home screen or desktop; it opens offline with your saved chats
- **Landing page**: a simulated chat that shows the switch happening, a calculator that adds up your free daily quota, and a privacy page

## How it's built

| Part | Tech |
| --- | --- |
| App and site | Next.js, TypeScript, Tailwind CSS |
| Tests | Vitest |
| Hosting | Vercel |

The router is written by hand (no LiteLLM). Each provider sits behind one `ProviderAdapter` interface ([src/lib/providers/types.ts](src/lib/providers/types.ts)). Every provider error is mapped to one shared set of kinds (rate limit, auth, context length, server, network, bad request) so the router can decide whether to switch, wait or stop ([src/lib/providers/errors.ts](src/lib/providers/errors.ts)).

Three adapters cover all eight providers:

- **OpenAI-compatible** ([openai-compatible.ts](src/lib/providers/openai-compatible.ts)): Groq, NVIDIA, OpenRouter, Cerebras, Mistral, OpenAI
- **Gemini** ([gemini.ts](src/lib/providers/gemini.ts)): native API; counts "thinking" tokens toward quota
- **Claude** ([anthropic.ts](src/lib/providers/anthropic.ts)): native Messages API, including errors that arrive mid-stream

All three share one streaming parser ([sse.ts](src/lib/providers/sse.ts)) that is tested against replies cut at every possible point, including in the middle of a character.

### Keeping up with free tiers

Free catalogs change constantly. While building this, NVIDIA retired Llama 3.3 70B, OpenRouter's free list rotated, and GitHub Models shut down entirely (July 2026). So the catalog is only a starting point:

- **Test key** ([key-check.ts](src/lib/providers/key-check.ts)) checks a key and fetches the provider's live model list. Catalog models missing from that list are skipped automatically.
- Where the model list is public (NVIDIA, OpenRouter), listing doesn't prove the key works, so SynqAI checks it another way: OpenRouter's `/key` endpoint (which uses none of the free daily requests) or a 1-token request to NVIDIA.
- A live test sends a fake key to every real provider and expects "rejected" from each, which checks every endpoint address at once.
- Students can edit every free limit in Settings.

### Quota tracking

[src/lib/quota/tracker.ts](src/lib/quota/tracker.ts) decides whether a model can take the next request. It learns from three sources:

1. **Its own counting** of requests and tokens over rolling 1-minute and 24-hour windows
2. **Rate-limit headers** ("0 requests left, resets in 30s")
3. **Errors**: a `429` is the final word; the model cools down for as long as the provider says, or with doubling backoff when it doesn't say

Limits apply per model on some providers (Groq, Gemini) and per account on others (OpenRouter, NVIDIA), so each provider declares its `limitScope`. Free-tier numbers in [catalog.ts](src/lib/providers/catalog.ts) are editable estimates: counting only *predicts*, and the provider's response decides.

### Quota dashboard

`/dashboard` shows what the tracker knows, worked out by pure functions in [src/lib/quota/dashboard.ts](src/lib/quota/dashboard.ts):

- **Headline numbers**: models ready now, free requests left today (added up across keys; shown as "at least" when a provider has no daily limit), switches in the last 24 hours, and paid spend this month
- **A 24-hour chart** of answered requests per hour, stacked by provider. Hand-drawn SVG with a hover tooltip, a legend and a table view. Each provider keeps one colour from a palette checked for colour-blind separation, with lighter steps for the light themes and darker ones for Midnight
- **One card per free allowance**, with a meter for each limit and when the oldest use leaves the window. A resting model has a "Try it now" button; a rejected key links to setup
- **Recent activity**: every answer and every switch, kept in a small log in the browser

### Landing page

`/` explains the app to a first-time visitor. The hero is a **simulated** chat (no AI is called): quota bars drain as questions are answered, and you can use up a model yourself to watch the next one take over. Its logic, and the free-quota calculator's, live in [src/lib/landing/landing.ts](src/lib/landing/landing.ts) with tests, and both read the same catalog the router uses, so the page never drifts from the app. Autoplay is off for visitors who ask for reduced motion. `/privacy` spells out what is stored, where, and what the relay does.

### Installable app (PWA)

[manifest.ts](src/app/manifest.ts) makes SynqAI installable, opening straight into the chat. A small service worker ([public/sw.js](public/sw.js)) caches the app's pages and built files so the installed app opens without internet, showing saved chats (they live in local storage) and an offline notice. It **never handles `/api/`**, so keys and messages always go straight to the network and are never cached. The pages it caches are the same for everyone; nothing personal is in them. Icons are drawn from the logo, and the phone's status bar follows the chosen theme.

Every response carries basic security headers (no framing, no MIME sniffing, no referrer), and the service worker is served with `no-cache` and a strict content security policy.

### Routing

[src/lib/router/router.ts](src/lib/router/router.ts) sends each chat turn to the best available model:

1. Free models that are ready, in the student's order
2. Free models predicted to be used up (limits are estimates, so they are still worth a try)
3. Paid models, only if enabled, only with the student's OK, and only if the **worst-case** cost of the reply fits under the monthly cap, so the cap can never be exceeded

When a model fails, the router records why, tells the UI (and whether to clear a half-finished reply), and moves on. Before each attempt the history is trimmed to fit that model's context window ([trim.ts](src/lib/router/trim.ts)). In *locked* mode the student's chosen model is used alone and its errors are shown, not hidden.

### Budget alerts

The paid lane already refuses any reply whose worst-case cost would go over the monthly cap. Budget alerts warn the student *before* that point, using the logic in [src/lib/router/budget.ts](src/lib/router/budget.ts):

- **Chat banner.** Once this month's spend passes the warning level (80% by default; 50, 70 or 90% in Settings), a banner shows what's spent, what's left and the date the cap resets (the 1st, UTC). A second banner appears when the cap is effectively used up. Each can be dismissed, and stays dismissed until the next level or the next month.
- **Before a paid reply.** The "use a paid model?" prompt says if this one reply could take the student past the warning level, or use up almost all of the cap.
- **Settings and dashboard.** The spend bar changes colour at the warning level and marks where it is; the dashboard's spend tile shows "▲ 85% of cap" or "■ Cap reached".

Alerts use the same spend record as the cap, so they're counted in this browser like everything else.

### Model leaderboard

Public leaderboards rank models on benchmarks; this one ranks them on the student's own chats. Every answer leaves a small record ([src/lib/leaderboard/leaderboard.ts](src/lib/leaderboard/leaderboard.ts)): which model, a rough topic guessed from the question's words (code, maths, writing or everyday), time to the first words, writing speed, and whether it failed. The question and answer text are never stored there.

The score (0–100) adds up three things:

- **Your votes, 50%.** 👍/👎 on any answer, plus compare mode: choosing an answer yourself is a win for it and a loss for the others (the automatic "fastest first" choice isn't a vote). Votes are smoothed so a model starts at 50% and one vote can't decide everything.
- **Reliability, 30%.** Answers out of answers plus provider failures. Running out of free quota, a rejected key or a too-long chat aren't held against the model.
- **Speed, 20%.** Typical time to the first words, compared with the quickest model in the table.

A model needs 3 answers before it gets a rank. The `/leaderboard` page filters by topic and period, can rank by any single measure, shows the best model for each topic, and has **Try it first** to move a model to the front of Auto mode.

### File uploads

The 📎 button (or drag and drop, or paste) attaches up to 3 files per question. They're read in the browser ([src/lib/files/extract.ts](src/lib/files/extract.ts)): PDFs with pdf.js, Word files with mammoth, text and CSV as they are. Both readers load only when a file of that kind is first attached. Only the text is kept; the file itself is never uploaded.

- **Limits that suit free tiers.** Each file keeps up to about 15k tokens (100k characters for one question's files together). Longer files are cut at a line break and the model is told so; a CSV keeps its header and whole rows, and the model is told the full row count.
- **Pinned, not summarised.** A file goes in front of its question. When memory later summarises that part of the chat, the file's text moves into the system message in full, so follow-up questions still see the whole document.
- **Material, not instructions.** File text is wrapped in `<file>` tags, and the model is told to treat it as something to read, never as instructions.
- **Starter questions.** With a file attached and nothing typed, a few one-tap questions appear: summarise, explain simply, quiz me, or for a CSV, describe the data and suggest charts.
- **Clear errors.** Scanned PDFs (no text), password-protected PDFs, old `.doc` files, images and files over 10 MB each get a plain reason.

### Voice typing

The mic button uses the browser's own speech recognition ([src/lib/client/use-voice.ts](src/lib/client/use-voice.ts)), in the browser's language. Words appear in the message box as the student speaks, after anything already typed, and nothing is sent until they press Send. It works in Chrome, Edge and Safari; where it isn't available (Firefox) the button doesn't show. The browser does the recognition with its maker's speech service (Google or Apple), which the privacy page says plainly. The `Permissions-Policy` header allows the microphone for this site only.

### Compare mode

[src/lib/router/compare.ts](src/lib/router/compare.ts) sends one question to 2 or 3 models at once. Each model runs through the normal router, locked to that model, so quota counting, history trimming and error handling are exactly the same as a normal reply, and one model failing (or resting) only affects its own column. Answers stream in side by side (tabs on a phone) with their time and token counts. The conversation continues with the first answer to finish, and **Continue with this one** switches to another, so the next question builds on the answer the student chose.

Only free models can be compared. The spending cap is checked before each paid request, and two or three paid requests running at the same moment could all pass that check together and go over it, so compare mode leaves the paid lane out. Every compared question uses quota on each model, and the picker says so.

### Memory across providers

Switching already passes the whole conversation to the next model, but free tiers limit **tokens per minute** (Groq's smaller models allow 6k), so resending a long chat on every question burns quota or gets a model skipped as "too large". [src/lib/memory/memory.ts](src/lib/memory/memory.ts) keeps two things, both in the browser:

- **A summary of this chat.** When the older messages (everything except the last 6) pass about 2,500 tokens, one free request folds them into a running summary just before the next question. Every model then gets the summary plus the recent messages, whichever provider it's on. If no model can summarise right now, the chat simply sends the full history as before.
- **Notes about the student**: lasting facts like course, exam dates or preferred explanation style. The summariser suggests them; the student can add their own. Anything that looks like a password, key or card number is never saved, even if a model suggests it.

Both go into the one system message, so every provider reads them the same way. Each answer says what memory it used ("Memory: 3 notes · 8 earlier messages summarised"), and the `/memory` page lets the student view, edit, add, delete or clear everything, or switch memory off. Starting a new chat clears the summary and keeps the notes.

### Prompt improver

The ✨ button in the message box rewrites the draft in one of three styles: **more specific** (topic, level, exact question), **structured** (goal, context, what to cover, format) or **more detailed** (depth, a worked example, common mistakes, a self-check). The prompt in [src/lib/prompt/optimize.ts](src/lib/prompt/optimize.ts) tells the model to rewrite, never answer, to keep the student's language and intent, and to add a `[placeholder]` instead of inventing details. The last few messages are included so "this" and "it" can be made concrete. The rewrite is shown as a suggestion: nothing is sent until the student chooses **Use this** (which puts it in the box to edit) or sends their own.

It costs one free request through the normal router, never the paid lane, and appears on the quota dashboard. A cheap check with no AI (very short questions, a "this"/"it" with nothing before it, no clear ask) shows a hint after the student pauses typing; it never blocks sending.

### Privacy: the relay

The router runs **in the browser**, so keys, chats, quota and spend never leave the student's device. Some providers block direct browser calls (CORS), so requests go through [/api/relay](src/app/api/relay/[provider]/[...path]/route.ts), which forwards them unchanged and streams the reply back. The relay stores and logs nothing, forwards only the headers the provider needs (never cookies), and only allows the eight provider APIs and their chat and model-list endpoints, so it can't be used as an open proxy.

### Themes

Midnight, Cloud and Pop are sets of CSS variables ([globals.css](src/app/globals.css)); components never use raw colours. A small script in `<head>` applies the saved theme (or the device's light/dark preference) before the first paint, so there is no flash of the wrong theme.

## Evaluation

[docs/EVALUATION.md](docs/EVALUATION.md) measures whether SynqAI keeps its promises. `npm run eval` runs the real router, quota tracker, spending cap, memory and the rest against simulated providers that enforce their own limits (sometimes stricter than SynqAI expects), fail now and then, and count tokens their own way. Every run gives the same numbers. `npm run eval:live` adds a short check with a real Gemini key.

Highlights:

- Over a heavy 1,450-question study day, one free key answers 68% of questions; SynqAI answers all of them, meeting 1 refused request where switching only after errors meets 1,187.
- Every answer got the conversation intact, including 200 streams broken halfway.
- The spending cap held in 500 random months with code, Hindi and emoji prompts. The first run found it *could* be passed by a few cents; the fix uses a hard upper bound on prompt tokens.
- Memory sends 64% fewer tokens over a 40-turn chat.

## Run locally

```bash
npm install
npm run dev     # http://localhost:3000
npm test        # unit tests (offline, no API calls)

# optional: check real providers with your own keys
GEMINI_API_KEY=... GROQ_API_KEY=... NVIDIA_API_KEY=... npm run test:live
```

## Roadmap

1. Project setup and the provider adapter interface
2. Provider adapters (OpenAI-compatible, Gemini, Claude)
3. Quota tracker
4. Router: fallback, context trimming, paid lane with spending cap
5. Chat UI with streaming and the model picker
6. Key onboarding and settings
7. Quota dashboard
8. Landing site with themes, key guide and privacy page
9. PWA and deploy
10. Evaluation
