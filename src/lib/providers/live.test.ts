/**
 * Live checks against real providers. Skipped unless a key is set, so normal
 * `npm test` never uses quota. Run with: npm run test:live
 * Keys come from the environment only; they are never written to disk here.
 */
import { describe, expect, it } from "vitest";
import { createAdapter } from "./index";
import { collect } from "./test-utils";
import type { ProviderId } from "./types";

const LIVE: { id: ProviderId; env: string; model: string }[] = [
  { id: "gemini", env: "GEMINI_API_KEY", model: process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite" },
  { id: "groq", env: "GROQ_API_KEY", model: process.env.GROQ_MODEL ?? "llama-3.1-8b-instant" },
  { id: "nvidia", env: "NVIDIA_API_KEY", model: process.env.NVIDIA_MODEL ?? "meta/llama-3.1-8b-instruct" },
];

for (const { id, env, model } of LIVE) {
  const key = process.env[env];
  describe.skipIf(!key)(`live: ${id}`, () => {
    it("streams a short reply and reports usage", { timeout: 30_000 }, async () => {
      const { events, text } = await collect(
        createAdapter(id).stream(
          {
            model,
            messages: [
              { role: "system", content: "Answer in one short sentence." },
              { role: "user", content: "What is the capital of France?" },
            ],
            maxOutputTokens: 200,
          },
          key!,
        ),
      );
      console.log(`[${id}] ${text.trim()}`);
      expect(text).toMatch(/paris/i);
      const usage = events.find((e) => e.type === "usage");
      expect(usage).toBeDefined();
    });

    it("reports a wrong key as an auth error", { timeout: 30_000 }, async () => {
      const err = await collect(
        createAdapter(id).stream({ model, messages: [{ role: "user", content: "hi" }] }, "invalid-key-123"),
      ).catch((e) => e);
      expect(err.kind).toBe("auth");
    });
  });
}
