# SynqAI

**Every free AI model, one chat. When one runs out, the next takes over.**

SynqAI is a chat app for students who don't want to pay for AI. You add your own free API keys (Gemini, Groq, NVIDIA, GitHub Models, OpenRouter, Cerebras, Mistral), and SynqAI uses them in turn. When one provider's free quota runs out, the conversation continues on the next one, without losing context.

> Work in progress.

## Planned features

- **Automatic switching** between free providers when a rate limit or daily quota is reached, with the conversation carried over and trimmed to fit each model's context window
- **Manual model picker**: stay on *Auto*, or lock the chat to one model
- **Optional paid lane**: OpenAI and Claude keys are used only as a last resort, under a monthly spending cap you set
- **Quota dashboard**: what's left on each provider, and paid spend so far
- **Three themes**: Midnight, Cloud and Pop
- **Private by design**: your keys and chats stay in your browser

## How it's built

| Part | Tech |
| --- | --- |
| App and site | Next.js, TypeScript, Tailwind CSS |
| Tests | Vitest |
| Hosting | Vercel |

The router is written by hand (no LiteLLM). Each provider sits behind one `ProviderAdapter` interface ([src/lib/providers/types.ts](src/lib/providers/types.ts)). Every provider error is mapped to one shared set of kinds (rate limit, auth, context length, server, network, bad request) so the router can decide whether to switch, wait or stop ([src/lib/providers/errors.ts](src/lib/providers/errors.ts)).

Three adapters cover all nine providers:

- **OpenAI-compatible** ([openai-compatible.ts](src/lib/providers/openai-compatible.ts)): Groq, NVIDIA, GitHub Models, OpenRouter, Cerebras, Mistral, OpenAI
- **Gemini** ([gemini.ts](src/lib/providers/gemini.ts)): native API; counts "thinking" tokens toward quota
- **Claude** ([anthropic.ts](src/lib/providers/anthropic.ts)): native Messages API, including errors that arrive mid-stream

All three share one streaming parser ([sse.ts](src/lib/providers/sse.ts)) that is tested against replies cut at every possible point, including in the middle of a character.

### Quota tracking

[src/lib/quota/tracker.ts](src/lib/quota/tracker.ts) decides whether a model can take the next request. It learns from three sources:

1. **Its own counting** of requests and tokens over rolling 1-minute and 24-hour windows
2. **Rate-limit headers** ("0 requests left, resets in 30s")
3. **Errors**: a `429` is the final word; the model cools down for as long as the provider says, or with doubling backoff when it doesn't say

Limits apply per model on some providers (Groq, Gemini) and per account on others (OpenRouter, NVIDIA), so each provider declares its `limitScope`. Free-tier numbers in [catalog.ts](src/lib/providers/catalog.ts) are editable estimates: counting only *predicts*, and the provider's response decides.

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
