import { describe, expect, it } from "vitest";
import { normalizeMessage, scrubPath, scrubText, shouldIgnore } from "./scrub";

describe("scrubText", () => {
  it("removes every provider's API key", () => {
    const keys = [
      "AIzaSyA1234567890abcdefghijklmnopqrstu",
      "sk-ant-api03-abcdefghijklmnopqrstuvwx",
      "sk-or-v1-abcdefghijklmnopqrstuvwx",
      "sk-proj-abcdefghijklmnopqrstuvwx",
      "gsk_abcdefghijklmnopqrstuvwx",
      "csk-abcdefghijklmnopqrstuvwx",
      "nvapi-abcdefghijklmnopqrstuvwx",
    ];
    for (const k of keys) {
      const out = scrubText(`Request failed with key ${k} today`, 500);
      expect(out).not.toContain(k);
      expect(out).toContain("[key]");
    }
  });

  it("removes bearer tokens and email addresses", () => {
    const out = scrubText("401 for Authorization: Bearer abc.def.ghi from asha.verma+test@example.co.in", 500);
    expect(out).toBe("401 for Authorization: Bearer [token] from [email]");
  });

  it("drops the query and hash from web addresses but keeps the path", () => {
    const out = scrubText("GET https://synqai-nu.vercel.app/chat?c=abc123&q=my+secret#top failed", 500);
    expect(out).toBe("GET https://synqai-nu.vercel.app/chat failed");
  });

  it("hides long quoted text, which is likely someone's message", () => {
    const out = scrubText('Unexpected token in JSON: "my bank password is hunter2 and my address is 12 Park Road"', 500);
    expect(out).not.toContain("hunter2");
    expect(out).toContain('"[text]"');
  });

  it("hides any other long token", () => {
    expect(scrubText("session abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOP1234 expired", 500)).toBe("session [token] expired");
  });

  it("keeps ordinary error text and stack frames readable", () => {
    const stack = "TypeError: Cannot read properties of undefined (reading 'map')\n    at ChatList (https://synqai-nu.vercel.app/_next/static/chunks/app-1a2b.js:1:2345)";
    expect(scrubText(stack, 4000)).toBe(stack);
  });

  it("shortens to the limit", () => {
    const out = scrubText("x ".repeat(400), 100);
    expect(out.length).toBe(100);
    expect(out.endsWith("…")).toBe(true);
  });

  it("handles empty values", () => {
    expect(scrubText(undefined, 10)).toBe("");
    expect(scrubText(null, 10)).toBe("");
  });
});

describe("scrubPath", () => {
  it("keeps only the path", () => {
    expect(scrubPath("/chat?c=123#x")).toBe("/chat");
    expect(scrubPath("")).toBe("");
  });
});

describe("normalizeMessage", () => {
  it("groups errors that differ only by numbers or ids", () => {
    expect(normalizeMessage("Timeout after 3000 ms on request 7f3a9c21d0")).toBe(normalizeMessage("Timeout after 4500 ms on request 0b1c2d3e4f"));
  });
});

describe("shouldIgnore", () => {
  it("ignores noise that isn't a SynqAI bug", () => {
    for (const message of [
      "",
      "Script error.",
      "ResizeObserver loop completed with undelivered notifications.",
      "AbortError: The user aborted a request.",
      "Failed to fetch",
      "TypeError: Load failed",
      "ChunkLoadError: Loading chunk 123 failed.",
    ]) {
      expect(shouldIgnore({ message }), message).toBe(true);
    }
  });

  it("ignores errors that only come from a browser extension", () => {
    expect(shouldIgnore({ message: "x is not defined", stack: "at chrome-extension://abc/content.js:1:1" })).toBe(true);
    expect(shouldIgnore({ message: "x is not defined", stack: "at chrome-extension://abc/c.js:1:1\nat /_next/static/chunks/a.js:1:1" })).toBe(false);
  });

  it("keeps real errors", () => {
    expect(shouldIgnore({ message: "Cannot read properties of undefined (reading 'map')" })).toBe(false);
  });
});
