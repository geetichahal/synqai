# SynqAI

**Every free AI model, one chat. When one runs out, the next takes over.**

**Live:** [synqai-nu.vercel.app](https://synqai-nu.vercel.app)

SynqAI is a chat app for anyone who uses AI and doesn't want to pay for it. You add your own free API keys (Gemini, Groq, Cerebras, NVIDIA, Mistral, OpenRouter), and SynqAI uses them in turn. When one provider's free quota runs out, the conversation continues on the next one without losing context. Sign up with your email and your keys, chats and settings follow you to any device, encrypted at rest and visible only to you.

![The chat: Gemini hit its rate limit, Groq took over with the conversation intact, and the answer renders its formula](docs/images/chat.png)

## Features

**Chat without running out**

- **Automatic switching** between free providers before a rate limit or daily quota is hit, with the conversation carried over and trimmed to fit each model's context window
- **Model picker**: stay on *Auto*, or lock the chat to one model
- **Choose who goes first**: the *First* button next to Compare lists your models in the order SynqAI tries them; click one to make it first, or nudge any up or down
- **Chat history**: every conversation is saved to your account and listed in the sidebar (Pinned, Today, Yesterday, Previous 7 days…); search, rename, pin or delete chats, and pick up any of them on another device
- **Memory across providers**: a running summary of long chats and notes about you, given to whichever model answers; view, edit or clear it all on the Memory page
- **Compare mode**: send one question to 2 or 3 free models, see the answers side by side, and choose which one the chat continues with

**Everyday tools**

- **File uploads**: attach PDF, Word (.docx), text or CSV files and ask about them: summaries, explanations, quizzes, or what's in your data
- **Voice typing**: press the mic and speak; your words appear in the message box to check before sending
- **Prompt improver**: rewrite a vague question to be more specific, structured or detailed, with a gentle hint when a question looks unclear
- **Maths**: formulas render properly (KaTeX), whichever style the model writes them in

**Know what you're using**

- **Quota dashboard**: what's left on each provider, a 24-hour usage chart, and recent switches
- **Model leaderboard**: which models work best for *you*, from your own 👍/👎, compare picks, failures and speed, overall and for code, maths, writing and everyday questions
- **Optional paid lane**: OpenAI and Claude keys, used only as a last resort and only under a monthly spending cap you set; the cap can't be passed
- **Budget alerts**: a warning when paid spend nears your cap (at 50, 70, 80 or 90%), and before any paid reply that would push you past it

**The app**

- **Guided setup**: steps for each provider, a *Test key* button, and a warning when a key looks like it belongs to a different provider
- **Accounts**: email sign-up with confirmation, log-in, "keep me logged in", a "Continue as …" screen when you're already logged in (or switch to another account), the last email filled in, forgotten-password emails, log-out, change password, delete account
- **Your own private workspace**: chats, keys, memory, usage and settings are saved to your account, encrypted at rest, and synced across your devices and tabs; download or erase it any time
- **Installable**: add it to your home screen or desktop
- **Light and dark themes**, a sidebar on desktop and a menu on phones
- **Landing page**: a simulated chat that shows the switch happening, a calculator that adds up your free daily quota, a privacy page and plain-language terms of use
- **Error tracking**: crashes in the browser and on the server are saved, scrubbed of keys, emails and chat text, and can be emailed to the owner

![The usage dashboard, dark theme: models ready, free requests left, a 24-hour chart, and Gemini resting after its rate limit](docs/images/dashboard.png)

## Does it work? The evaluation

[docs/EVALUATION.md](docs/EVALUATION.md) measures whether SynqAI keeps its promises. `npm run eval` runs the real router, quota tracker, spending cap, memory and the rest against simulated providers that enforce their own limits (sometimes stricter than SynqAI expects), fail now and then, and count tokens their own way. Every run gives the same numbers. `npm run eval:live` adds a short check with a real Gemini key.

- Over a heavy 1,450-question day, one free key answers 68% of questions. SynqAI answers all of them, meeting 1 refused request where switching only after errors meets 1,179.
- Every answer got the conversation intact, including 200 streams that broke halfway.
- The spending cap held in 500 random months with English, code, hex, Hindi and emoji prompts.
- Memory sends 64% fewer tokens over a 40-turn chat.
- Live: 5/5 questions answered correctly (each checked for the facts it must contain), with first words in about half a second, a rejected key switched cleanly to the next model, and a detail buried in 3 pages of notes was found.

The evaluation also found two real problems, both fixed: the spending cap *could* be passed by a few cents with code, Hindi or emoji prompts (the worst case used a token estimate; it now uses a hard upper bound), and the leaderboard let small speed differences outweigh the user's votes.

## How it's built

| Part | Tech |
| --- | --- |
| App and site | Next.js 16, React 19, TypeScript, Tailwind CSS 4 |
| Answers | react-markdown, KaTeX |
| Files | pdf.js (PDF), mammoth (Word), both loaded only when needed |
| Voice | The browser's Web Speech API |
| Accounts | Better Auth: email and password (scrypt), email confirmation, reset links, database sessions, rate limits |
| Database | Postgres (Neon in production, PGlite locally and in tests) with Drizzle ORM and migrations |
| Email | Any SMTP service through Nodemailer (Gmail app password, Brevo, Resend…) |
| Tests | Vitest: 358 unit and integration tests, an evaluation suite, and opt-in live tests; browser tests with Puppeteer and Chrome |
| Hosting | Vercel |

```
src/
  app/            pages: (app)/ holds the signed-in pages (chat, setup, settings, dashboard, memory, leaderboard)
                  behind one shell; /login, /signup, /verify-email, /forgot-password, /reset-password, /privacy, /terms;
                  error.tsx and global-error.tsx show a crash screen and report it
    api/          auth/ (Better Auth), data/ (each user's data), relay/ (to the AI providers), errors/ (crash reports)
  instrumentation.ts  sends server errors to the error tracker
  components/     UI, one folder per page
  lib/
    providers/    one adapter interface, three adapters, the free-model catalog, key checks
    router/       routing, trimming, cost and spending cap, compare mode, budget alerts
    quota/        quota tracker and dashboard numbers
    memory/       chat summary and notes
    files/        reading and sizing attached files
    leaderboard/  per-answer records and the score
    prompt/       prompt improver
    client/       stores, the account (loading and saving data), React hooks (chat, voice, budget...), PWA
    server/       auth, database schema and connection, encrypted per-user data, email
  eval/           the simulated world, scenarios and report
drizzle/          SQL migrations
e2e/              browser tests: accounts, password reset, chat history, error reports
```

### Providers

The router is written by hand (no LiteLLM). Each provider sits behind one `ProviderAdapter` interface ([src/lib/providers/types.ts](src/lib/providers/types.ts)). Every provider error is mapped to one shared set of kinds (rate limit, auth, context length, server, network, bad request) so the router can decide whether to switch, wait or stop ([src/lib/providers/errors.ts](src/lib/providers/errors.ts)).

Three adapters cover all eight providers:

- **OpenAI-compatible** ([openai-compatible.ts](src/lib/providers/openai-compatible.ts)): Groq, NVIDIA, OpenRouter, Cerebras, Mistral, OpenAI
- **Gemini** ([gemini.ts](src/lib/providers/gemini.ts)): native API; counts "thinking" tokens toward quota
- **Claude** ([anthropic.ts](src/lib/providers/anthropic.ts)): native Messages API, including errors that arrive mid-stream

All three share one streaming parser ([sse.ts](src/lib/providers/sse.ts)) that is tested against replies cut at every possible point, including in the middle of a character.

**One contract for every provider.** [contract.test.ts](src/lib/providers/contract.test.ts) runs the same 12 checks on all eight adapters (96 in all), with replies in each API's real format: the full answer and token usage arrive however the stream is chunked (one byte at a time, or Hindi and emoji split mid-character); the key goes in a header, never the URL; and a wrong key, a rate limit (with its wait time), a server error, a too-long conversation, a dropped connection, garbage instead of JSON and the user pressing Stop each come out as the right kind of error. It found one real bug: Gemini's "input token count exceeds the maximum" wasn't recognised as a too-long conversation, so the router gave up instead of moving to a model with a bigger context window.

### Keeping up with free tiers

Free catalogs change constantly. While building this, NVIDIA retired Llama 3.3 70B, OpenRouter's free list rotated, and GitHub Models shut down entirely (July 2026). So the catalog is only a starting point:

- **Test key** ([key-check.ts](src/lib/providers/key-check.ts)) checks a key and fetches the provider's live model list. Catalog models missing from that list are skipped automatically.
- Where the model list is public (NVIDIA, OpenRouter), listing doesn't prove the key works, so SynqAI checks it another way: OpenRouter's `/key` endpoint (which uses none of the free daily requests) or a 1-token request to NVIDIA.
- A live test sends a fake key to every real provider and expects "rejected" from each, which checks every endpoint address at once.
- Users can edit every free limit in Settings.

### Quota tracking

[src/lib/quota/tracker.ts](src/lib/quota/tracker.ts) decides whether a model can take the next request. It learns from three sources:

1. **Its own counting** of requests and tokens over rolling 1-minute and 24-hour windows
2. **Rate-limit headers** ("0 requests left, resets in 30s")
3. **Errors**: a `429` is the final word; the model rests for as long as the provider says, or with doubling backoff when it doesn't say

Limits apply per model on some providers (Groq, Gemini) and per account on others (OpenRouter, NVIDIA), so each provider declares its `limitScope`. Free-tier numbers in [catalog.ts](src/lib/providers/catalog.ts) are editable estimates: counting only *predicts*, and the provider's response decides.

### Routing

[src/lib/router/router.ts](src/lib/router/router.ts) runs in the browser and sends each chat turn to the best available model:

1. Free models that are ready, in the user's order
2. Free models predicted to be used up (limits are estimates, so they are still worth a try)
3. Free models resting only because of a server or network error moments ago (better than giving up)
4. One more try of the free models that failed with a server or network error before writing anything, after 1.2 s
5. Paid models, only if enabled, only with the user's OK, and only if the **worst-case** cost of the reply fits under the monthly cap

When a model fails, the router records why, tells the UI (and whether to clear a half-finished reply), and moves on; a rejected key skips that provider's other models too. Steps 3 and 4 came from using SynqAI with one real Gemini key: Gemini's free tier sometimes answers `503 high demand`, and with one key that used to end the question, then block the next ones for 30 s. Now a hiccup costs about a second, and rate-limit rests set by the provider are still respected. The chat shows what happened ("tried again", "switched from", or "failed"), not always "switched". Before each attempt the history is trimmed to fit that model's context window ([trim.ts](src/lib/router/trim.ts)). In *locked* mode the chosen model is used alone and its errors are shown, not hidden.

**Choosing the order.** The *First* button next to Compare ([OrderPicker.tsx](src/components/chat/OrderPicker.tsx)) shows the user's usable models (a key, not switched off, paid ones only when the paid lane is on), numbered in the order above. Clicking a model makes it first ([`moveToFront`](src/lib/router/order.ts)); the arrows move one up or down. It edits the same saved order as Settings → Models, so it follows the user to other devices. Free models always stay ahead of paid ones whatever the order, and while a model is locked at the top the panel says the order isn't in use, with a *Switch to Auto* link.

**Knowing who's answering.** Each attempt adds one line to the system prompt naming the model and provider that is about to answer ([`withModelIdentity`](src/lib/router/router.ts)), so "which model are you?" gets a straight answer, also after a switch. It's worded as background ("don't mention this unless asked"): an earlier "say that plainly before anything else" made Gemini Flash-Lite open 5 of 5 answers with "I am Gemini…"; the new wording does it in 0 of 5 and still names itself when asked. Background jobs (memory summaries, the prompt improver) leave it out.

### The spending cap

The worst case of a paid reply is its longest allowed answer plus the most tokens its prompt can possibly be: its size in UTF-8 bytes, because the paid providers' tokenizers never make a token smaller than one byte ([tokens.ts](src/lib/router/tokens.ts)). A reply starts only if that worst case fits in what's left of the cap, so the cap can't be passed, whatever language or content the prompt has. (The usual estimate of about 4 characters per token is still used for choosing models and trimming, where being a little off is harmless.)

### Budget alerts

Budget alerts warn the user *before* the cap, using [src/lib/router/budget.ts](src/lib/router/budget.ts):

- **Chat banner.** Once this month's spend passes the warning level (80% by default; 50, 70 or 90% in Settings), a banner shows what's spent, what's left and the date the cap resets (the 1st, UTC). A second banner appears when the cap is effectively used up. Each can be dismissed, and stays dismissed until the next level or the next month.
- **Before a paid reply.** The "use a paid model?" prompt says if this one reply could take the user past the warning level, or use up almost all of the cap.
- **Settings and dashboard.** The spend bar changes colour at the warning level and marks where it is; the dashboard's spend tile shows "▲ 85% of cap" or "■ Cap reached".

### Memory across providers

Switching passes the whole conversation to the next model, but free tiers limit **tokens per minute** (Groq's smaller models allow 6k), so resending a long chat on every question burns quota or gets a model skipped as "too large". [src/lib/memory/memory.ts](src/lib/memory/memory.ts) keeps two things, both in the browser:

- **A summary of this chat.** When the older messages (everything except the last 6) pass about 2,500 tokens, one free request folds them into a running summary just before the next question. Every model then gets the summary plus the recent messages, whichever provider it's on. If no model can summarise right now, the chat simply sends the full history.
- **Notes about the user**: lasting facts like their job, projects, deadlines or preferred answer style. The summariser suggests them; the user can add their own. Anything that looks like a password, key or card number is never saved, even if a model suggests it.

Both go into the one system message, so every provider reads them the same way. Each answer says what memory it used ("Memory: 3 notes · 8 earlier messages summarised"), and the `/memory` page lets the user view, edit, add, delete or clear everything, or switch memory off. Each saved chat keeps its own summary, so reopening an old chat brings its summary back; the notes are shared by all chats.

### Chat history

Every conversation is saved as it happens, titled after its first question, and listed in the sidebar (in the phone menu on small screens), newest first, under **Pinned**, **Today**, **Yesterday**, **Previous 7 days**, **Previous 30 days** and then by month. [src/lib/client/chats.ts](src/lib/client/chats.ts) and [ChatList.tsx](src/components/shell/ChatList.tsx):

- **New chat** starts an empty conversation and keeps the old one in the list. Clicking a chat opens it where you left off, and a reload reopens the same chat.
- **Search chats** matches every word you type against the titles and first questions.
- **The ⋯ menu** on each chat can **rename** it, **pin** it to the top, or **delete** it (after a confirmation). Settings has **Delete all chats**.
- **One row per chat.** The list is loaded at start-up, but each conversation is its own encrypted row, fetched only when it's opened, so the app starts just as fast with hundreds of chats. A chat opened on one device is there on the next. Up to 500 chats are kept; past that, the app asks you to delete some old ones.
- **Answers land where they were asked.** While an answer is still coming in, the other chats can't be opened (press Stop to switch now), so a reply never ends up in the wrong conversation.
- **Nothing is lost on upgrade.** The single conversation saved by earlier versions moves into the list on first load.

![Chat history, dark theme: chats grouped by day with one pinned, and the ⋯ menu open with Rename, Pin to top and Delete](docs/images/history.png)

<p align="center"><img src="docs/images/history-phone.png" alt="Chat history on a phone: the menu lists the saved chats under the page links" width="300"></p>

### Compare mode

[src/lib/router/compare.ts](src/lib/router/compare.ts) sends one question to 2 or 3 models at once. Each model runs through the normal router, locked to that model, so quota counting, history trimming and error handling are the same as a normal reply, and one model failing (or resting) only affects its own column. Answers stream in side by side (tabs on a phone) with their time and token counts. The conversation continues with the first answer to finish, and **Continue with this one** switches to another, so the next question builds on the answer the user chose.

Only free models can be compared: two or three paid requests running at the same moment could all pass the cap check together, so compare mode leaves the paid lane out. Every compared question uses quota on each model, and the picker says so.

### File uploads

The 📎 button (or drag and drop, or paste) attaches up to 3 files per question. They're read in the browser ([src/lib/files/extract.ts](src/lib/files/extract.ts)): PDFs with pdf.js, Word files with mammoth, text and CSV as they are. Only the text is kept; the file itself is never uploaded.

- **Limits that suit free tiers.** Each file keeps up to about 15k tokens (100k characters for one question's files together). Longer files are cut at a line break and the model is told so; a CSV keeps its header and whole rows, and the model is told the full row count.
- **Pinned, not summarised.** A file goes in front of its question. When memory later summarises that part of the chat, the file's text moves into the system message in full, so follow-up questions still see the whole document.
- **Material, not instructions.** File text is wrapped in `<file>` tags, and the model is told to treat it as something to read, never as instructions.
- **Starter questions.** With a file attached and nothing typed, one-tap questions appear: summarise, explain simply, quiz me, or for a CSV, describe the data and suggest charts.
- **Clear errors.** Scanned PDFs (no text), password-protected PDFs, old `.doc` files, images and files over 10 MB each get a plain reason.

### Voice typing

The mic button uses the browser's own speech recognition ([src/lib/client/use-voice.ts](src/lib/client/use-voice.ts)), in the browser's language. Words appear in the message box as the user speaks, after anything already typed, and nothing is sent until they press Send. It works in Chrome, Edge and Safari; where it isn't available (Firefox) the button doesn't show. The browser does the recognition with its maker's speech service (Google or Apple), which the privacy page says plainly. The `Permissions-Policy` header allows the microphone for this site only.

### Prompt improver

The ✨ button in the message box rewrites the draft in one of three styles: **more specific** (topic, level, exact question), **structured** (goal, context, what to cover, format) or **more detailed** (depth, a worked example, common mistakes, a self-check). The prompt in [src/lib/prompt/optimize.ts](src/lib/prompt/optimize.ts) tells the model to rewrite, never answer, to keep the user's language and intent, and to add a `[placeholder]` instead of inventing details. The rewrite is a suggestion: nothing is sent until the user chooses **Use this** (which puts it in the box to edit) or sends their own.

It costs one free request, never the paid lane. A cheap check with no AI (very short questions, a "this"/"it" with nothing before it, no clear ask) shows a hint after the user pauses typing; it never blocks sending.

### Quota dashboard

`/dashboard` shows what the tracker knows, worked out by pure functions in [src/lib/quota/dashboard.ts](src/lib/quota/dashboard.ts):

- **Headline numbers**: models ready now, free requests left today, switches in the last 24 hours, and paid spend this month
- **A 24-hour chart** of answered requests per hour, stacked by provider: hand-drawn SVG with a hover tooltip, a legend and a table view, in a palette checked for colour-blind separation
- **One card per free allowance**, with a meter for each limit and when it frees up; a resting model has a "Try it now" button
- **Recent activity**: every answer and every switch

### Model leaderboard

Public leaderboards rank models on benchmarks; this one ranks them on the user's own chats. Every answer leaves a small record ([src/lib/leaderboard/leaderboard.ts](src/lib/leaderboard/leaderboard.ts)): which model, a rough topic guessed from the question's words (code, maths, writing or everyday), time to the first words, writing speed, and whether it failed. The question and answer text are never stored there.

The score (0–100) adds up three things:

- **Your votes, 50%.** 👍/👎 on any answer, plus compare mode: choosing an answer yourself is a win for it and a loss for the others. Votes are smoothed so a model starts at 50% and one vote can't decide everything.
- **Reliability, 30%.** Answers out of answers plus provider failures. Running out of free quota, a rejected key or a too-long chat aren't held against the model.
- **Speed, 20%.** Time to the first words: the quickest model gets full marks, and each second slower costs a fifth of them.

A model needs 3 answers before it gets a rank, and the page says "Close race" when the top two are less than 5 points apart. `/leaderboard` filters by topic and period, can rank by any single measure, shows the best model for each topic, and has **Try it first** to move a model to the front of Auto mode.

### Accounts and each user's data

Sign-up, log-in and sessions use **Better Auth** ([src/lib/server/auth.ts](src/lib/server/auth.ts)) on Postgres through **Drizzle** ([schema.ts](src/lib/server/db/schema.ts), migrations in [drizzle/](drizzle/)):

- **Email confirmation first.** A new account can't be used until the emailed link is opened; logging in before that sends a fresh link. Links expire after 24 hours.
- **Forgotten passwords.** A reset link works once, within an hour, and resetting logs out every other device. Asking for a link answers the same way whether or not the email has an account, and emails are sent after the response, so the timing doesn't give it away either.
- **Passwords** are stored only as salted scrypt hashes. Log-in (5 a minute), sign-up, reset and resend requests are rate-limited per address, with the counts in the database so they hold across serverless instances. On Vercel the address comes from a header the platform sets, which a client can't fake.
- **Sessions** are database rows behind an HTTP-only, secure cookie, for 7 days ("keep me logged in") or until the browser closes.

**Each user's data** is one row per kind (the chat list, keys, settings, quota, memory, leaderboard…) plus one row per saved chat, in a `user_data` table, through [/api/data](src/app/api/data/route.ts) ([user-data.ts](src/lib/server/user-data.ts)):

- **Isolation.** The user id always comes from the session, never from the request, and every query is filtered by it, so no request can reach another user's rows. Only the known data names are accepted, bodies must be JSON under 4 MB, and changes must come from SynqAI's own pages (the `Origin` is checked).
- **Encrypted at rest.** Every value is encrypted with AES-256-GCM using `DATA_ENCRYPTION_KEY`, which is kept out of the database. The user id and data name are bound in as associated data, so a row copied into another account can't be decrypted there.
- **In the browser** ([account.ts](src/lib/client/account.ts)), the stores keep working as before on an in-memory copy loaded at start-up. Each change is saved a moment later (one request per kind of data), retried with backoff when offline, sent on the way out if the tab closes, and shared with other open tabs. The sidebar shows "All changes saved", "Saving…" or "Offline". Data saved in the browser by the earlier, account-free version is moved into the account at first sign-in.
- **Settings** can change your name or password, log out, download everything as JSON (every chat included), delete all chats, erase all data, or delete the account (password required).

**How it's tested.**

- **[accounts.test.ts](src/lib/server/accounts.test.ts): 16 integration tests** on the real routes and a real Postgres (PGlite, in memory). They cover sign-up, log-in being refused until the email is confirmed, short passwords, bad emails and wrong passwords, no plain password stored, log-out, a reset link that works once and logs out other devices, the same answer for unknown emails, the log-in rate limit, two users' data kept apart, encryption at rest (with a copied row refused), cross-site and signed-out writes refused, erasing data and deleting the account, the relay refusing signed-out visitors, and saved chats: kept out of the start-up load, readable only by their owner, bad names refused, and the 500-chat limit.
- **[error-reports.test.ts](src/lib/server/error-reports.test.ts) and [scrub.test.ts](src/lib/errors/scrub.test.ts): 24 tests** for error tracking: every provider's key, emails, tokens, query strings and long quoted text removed; the same error grouped; the alert sent once then at most hourly; noise ignored; the 500-kind cap and 30-day clean-up; and `/api/errors` refusing other sites, oversized or malformed reports, and bursts.
- **[e2e/](e2e/): 65 browser checks** in Chrome against a production build, following the real confirmation and reset emails:
  - [accounts.e2e.mjs](e2e/accounts.e2e.mjs) (23): sign-up and confirmation, old browser data moved into the account, a chat saved and still there after a reload and on a second device, a second user seeing none of it, log-out, being returned to the page you wanted, the "Continue as" screen and switching accounts, and the phone layout and menu.
  - [password.e2e.mjs](e2e/password.e2e.mjs) (13): the forgot-password flow, mismatched passwords, a used link refused, other devices logged out, the old password refused and the new one keeping the data, changing the password in Settings, and deleting the account.
  - [errors.e2e.mjs](e2e/errors.e2e.mjs) (9): the terms page and its links, a crash in the page reported once and accepted, with the key, email and `?query` removed before it leaves the browser, and a malformed report refused.
  - [history.e2e.mjs](e2e/history.e2e.mjs) (20): chats saved, listed and reopened (also after a reload), chats kept out of the start-up load, renaming, pinning, searching, the same chats on a second device, switching blocked while an answer is being written, an answer landing in the chat it was asked in, deleting (from the account too), and the phone menu.
- **On the live site (19 December 2026).** The same checks were run against the deployed site at [synqai-nu.vercel.app](https://synqai-nu.vercel.app), with its Neon database and real Gmail delivery, using two throwaway accounts that were deleted afterwards. **All 29 passed:**
  - *Signing in:* the emailed confirmation link signs the user in; the session cookie is `HttpOnly`, `Secure` and `SameSite=Lax`; a second device logs in with email and password and sees the same saved data; logging out on one device leaves the other signed in.
  - *Saving data:* a value saved to the account reads back from the database; malformed JSON is refused (400) and anything over 4 MB is refused (413).
  - *Two users:* each one sees only their own values under the same data name, a new account starts empty, and one user erasing everything leaves the other's data untouched.
  - *Relay:* a signed-in request reaches the provider (a fake Groq key came back as Groq's own "Invalid API Key").
  - *Pages:* all six app pages open while signed in, with no browser errors.
  - *Deleting:* both accounts were deleted with their passwords and could not log in afterwards.

  Checks that need no account also passed on the live site:
  - *Rate limit:* the sixth wrong password within a minute is blocked (429).
  - *Refused requests:* sign-ins from another website are refused ("Invalid origin"), and signed-out writes and relay calls are refused (401).
  - *Forgot password:* it gives the same reply for unknown emails.
  - *Caching:* `/api/data` is sent with `no-store`.
  - *Secrets:* none of them, nor the database address, appear in the 1.2 MB of JavaScript sent to the browser.
  - *Browser and layout:* every page loads with no console or security-policy errors, in light and dark, with no sideways scrolling at phone width.

  The password-reset email was not repeated live; it is covered by the browser tests above.

![Log-in, dark theme](docs/images/login.png)

### Privacy: the relay

The router runs **in the browser**. Some providers block direct browser calls (CORS), so requests go through [/api/relay](src/app/api/relay/[provider]/[...path]/route.ts), which forwards them unchanged and streams the reply back. The relay only works for signed-in users, stores and logs nothing, forwards only the headers the provider needs (never cookies), and only allows the eight provider APIs and their chat and model-list endpoints, so it can't be used as an open proxy. `/privacy` lists everything that is stored and how it's protected.

Every page has a **Content Security Policy** whose `connect-src 'self'` lets the page send data only back to SynqAI, so even injected script couldn't post keys to another server. It also blocks framing, MIME sniffing and referrers, and allows the microphone for this site only.

### Terms of use

[/terms](src/app/terms/page.tsx) is written in plain language, with a short version at the top. It covers:

- **What SynqAI is:** a free app that uses keys you add, so it doesn't sell AI access itself.
- **Your keys:** you follow each provider's rules, free limits can change, and paid keys are billed by the provider.
- **Fair use:** nothing illegal, no getting into other people's accounts, and no using the relay for anything but chatting.
- **AI answers can be wrong:** don't rely on them for medical, legal, financial or safety decisions.
- **Your content stays yours.**
- **Offered "as is":** no promise it will always be available or error-free.
- **Leaving and changes:** you can delete your account any time, and important changes to the terms are announced first.

Sign-up says that creating an account means agreeing to the terms and the privacy page. The terms are linked from the footer, the login and sign-up pages, and the privacy page. They're a sensible starting point, not legal advice.

### Error tracking

Errors are caught in three places: the browser's own `error` and `unhandledrejection` events, React error boundaries ([error.tsx](src/app/error.tsx), [global-error.tsx](src/app/global-error.tsx)) that also show a "Something went wrong · Try again" screen, and Next.js's `onRequestError` hook ([instrumentation.ts](src/instrumentation.ts)) for pages, API routes and server actions. Built in rather than a hosted service: no extra account, no third-party script, and the CSP stays `connect-src 'self'`.

- **Scrubbed twice** ([scrub.ts](src/lib/errors/scrub.ts)): in the browser before sending, and on the server before saving. API keys of every provider, bearer tokens, emails, `?query` strings, long quoted text and long tokens are replaced. Reports aren't linked to an account.
- **Grouped**: one row per kind of error (a hash of where, name and message with numbers removed) with a count, so a crash loop is one row, not thousands. Noise is dropped: pressing Stop, being offline, `ResizeObserver` warnings, browser extensions, an old tab after a deploy.
- **Bounded**: at most 10 reports per page load and 20 per minute per address, 16 KB per report, 500 kinds in the table, and kinds unseen for 30 days are deleted.
- **Alerts (optional)**: with `ERROR_ALERT_EMAIL` set, the owner gets an email the first time a kind appears and at most once an hour after that ([error-reports.ts](src/lib/server/error-reports.ts)). The hourly limit is claimed in a single `UPDATE`, so two reports at once can't both send. `npm run errors` lists them all.

### Installable app (PWA)

[manifest.ts](src/app/manifest.ts) makes SynqAI installable, opening straight into the chat. A small service worker ([public/sw.js](public/sw.js)) caches the app's pages and built files so it opens quickly, and shows a clear "can't reach SynqAI" screen without internet. It **never handles `/api/`**, so account data, keys and messages are never cached. The service worker itself is served with `no-cache` and its own strict content security policy.

### Landing page and design

`/` explains the app to a first-time visitor. The hero is a **simulated** chat (no AI is called): quota bars drain as questions are answered, and you can use up a model yourself to watch the next one take over. It and the free-quota calculator read the same catalog the router uses, so the page never drifts from the app ([src/lib/landing/landing.ts](src/lib/landing/landing.ts)).

The design is one system of CSS variables ([globals.css](src/app/globals.css)): neutral greys, a single teal accent for actions, status colours only for status, and chart colours checked for colour-blind separation. Light and dark use the same variables, and components never use raw colours. A small script in `<head>` applies the saved theme (or the device's preference) before the first paint, so there's no flash of the wrong theme. Signed-in pages share one shell ([AppShell.tsx](src/components/shell/AppShell.tsx)): a sidebar with the account and save status on desktop, a top bar and slide-in menu on phones. It also guards the pages, showing a loading state until the account is ready and sending signed-out visitors to log in and back.

![The landing page, light theme, with the simulated chat](docs/images/landing.png)

## Run locally

No database or email account is needed to develop: without `DATABASE_URL` the app uses PGlite (Postgres in WebAssembly) in `.data/`, and without SMTP the account emails are written to `.data/outbox.jsonl`, where you can open the links.

```bash
npm install
npm run dev          # http://localhost:3000
npm test             # unit and integration tests (offline, no API calls)
npm run typecheck
npm run lint
npm run eval         # the evaluation; writes docs/EVALUATION.md (offline)

# browser tests (needs Google Chrome; set CHROME_PATH if it's somewhere unusual)
npm run build
ALLOW_LOCAL_DB=1 MAIL_OUTBOX=1 BETTER_AUTH_URL=http://localhost:3000 npm start   # one terminal
npm run test:e2e                                                                  # another

# optional, with your own keys
GEMINI_API_KEY=... npm run eval:live              # short graded live check, added to the report
GEMINI_API_KEY=... GROQ_API_KEY=... NVIDIA_API_KEY=... npm run test:live
```

Then sign up, confirm your email (the link is in `.data/outbox.jsonl` locally), go to **API keys**, and add at least one free key. Gemini and Groq take a minute to get, and the page links to each.

## Deploy

The live site runs on Vercel (free Hobby plan) with a Neon Postgres database and Gmail for the account emails. Every push to `main` deploys again.

### 1. Database

In the Vercel project, open **Storage** and connect a free **Neon** Postgres database. Neon adds `DATABASE_URL` (and a few related variables) to the project by itself. Check that `DATABASE_URL` is set for **Production**.

There is nothing to run by hand: `npm run build` runs [scripts/migrate.mjs](scripts/migrate.mjs) first, which creates or updates the tables before Next.js builds.

### 2. Email sender

The confirmation and password-reset emails go out through any SMTP service. The simplest is a Gmail account kept just for the app (every user sees this address as the sender):

1. Turn on **2-Step Verification** for that Google account.
2. Create an app password at [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords). Google shows 16 letters in groups of four; use them **without the spaces**.

Gmail allows about 500 emails a day, which is plenty for a class or a demo. For more, any SMTP provider (Brevo, Resend, Mailgun) works by changing the same variables.

### 3. Secrets

Run this twice in a terminal and keep the two results private:

```bash
openssl rand -base64 32
```

The first is `BETTER_AUTH_SECRET` (signs sessions), the second `DATA_ENCRYPTION_KEY` (encrypts each user's saved data). Never change `DATA_ENCRYPTION_KEY` after launch, or saved data can no longer be read.

### 4. Environment variables

In Vercel → the project → **Settings → Environment Variables**, add these for **Production** and **Preview**, with real values, not the placeholders from the example file:

| Name | Value |
|---|---|
| `BETTER_AUTH_SECRET` | first `openssl` result |
| `DATA_ENCRYPTION_KEY` | second `openssl` result |
| `BETTER_AUTH_URL` | the site's main address, e.g. `https://synqai-nu.vercel.app` |
| `SMTP_HOST` | `smtp.gmail.com` |
| `SMTP_PORT` | `465` |
| `SMTP_USER` | the full Gmail address |
| `SMTP_PASS` | the 16-letter app password, no spaces |
| `MAIL_FROM` | `SynqAI <the same Gmail address>` |
| `ERROR_ALERT_EMAIL` | optional: where crash alerts go (any inbox you read) |

The full list with comments is in [.env.example](.env.example). A running deployment only reads variables when it is built, so after adding or editing any of them, go to **Deployments → ⋯ → Redeploy**.

### 5. Check it on the live site

1. Open the main address (`BETTER_AUTH_URL`), sign up with a real inbox, and wait for "Confirm your email".
2. Click the link. The device that opens the link is the one that gets signed in; on any other device, just log in with the same email and password.
3. Log out, use **Forgot password**, and check that the reset email arrives too.

### Seeing errors

With `ERROR_ALERT_EMAIL` set, new kinds of error arrive by email. To see the full list, copy the database address once with `npx vercel env pull .env.local` (git-ignored), then run `npm run errors`; after deploying a fix, `npm run errors -- --clear` empties the list.

### When something doesn't work

Vercel → **Logs** shows every failure, and email failures are written as `[email] not sent: <reason>`. The ones met while setting up this site:

| What you see | Cause | Fix |
|---|---|---|
| `535-5.7.8 Username and Password not accepted` | Gmail refused `SMTP_USER` / `SMTP_PASS`: a placeholder, a typo, spaces in the app password, or an app password from a different Google account | Make a new app password, paste it without spaces, check `SMTP_USER` is that same account, redeploy |
| `BETTER_AUTH_SECRET should be at least 32 characters` / `appears low-entropy` | The secret is still placeholder text | Replace it with an `openssl rand -base64 32` result, redeploy |
| `Invalid origin` | The request came from an address the app doesn't trust | It trusts `BETTER_AUTH_URL` and the addresses Vercel gives the same deployment ([auth.ts](src/lib/server/auth.ts)); check `BETTER_AUTH_URL` matches the site's address |
| Sign-up succeeds, no `[email]` error, but nothing in the inbox | The email went out but landed elsewhere | Look in Spam. If you signed up with the sender Gmail itself, Gmail often files it only under **Sent**; its link works from there too |
| No email at all for an address used before | A second sign-up with the same address doesn't send a new confirmation | Log in instead; an unconfirmed account gets a **Resend email** button |

## How it was built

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

Added along the way: compare mode, the prompt improver, memory across providers, budget alerts, the model leaderboard, file uploads and voice typing.

Then a production pass: an audit (a content security policy, a patched KaTeX, the relay limited to signed-in users), email accounts with a Postgres database and encrypted per-user data, a provider contract test across all eight adapters, a graded live evaluation, and a redesign around one neutral visual system.

Last, error tracking and a terms of use page, before inviting real users.
