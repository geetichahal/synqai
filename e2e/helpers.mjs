// Shared pieces for the browser tests: finding Chrome, the site to test, and small page helpers.
import { existsSync } from "node:fs";

/** The site under test. Defaults to a local production server (npm run build && npm start). */
export const BASE = (process.env.BASE_URL || "http://localhost:3000").replace(/\/$/, "");

const CHROME_PATHS = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
];

/** Chrome from CHROME_PATH, or the usual install places. */
export function chromePath() {
  const found = [process.env.CHROME_PATH, ...CHROME_PATHS].find((p) => p && existsSync(p));
  if (!found) throw new Error("Chrome not found. Install Google Chrome or set CHROME_PATH to its executable.");
  return found;
}

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Faked streaming replies, so the tests never call a real AI provider or need a real key. */
export function sse(text) {
  return (
    text
      .match(/[\s\S]{1,20}/g)
      .map((c) => `data: ${JSON.stringify({ choices: [{ delta: { content: c } }] })}\n\n`)
      .join("") + `data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 40, completion_tokens: 12 } })}\n\ndata: [DONE]\n\n`
  );
}

/** Helpers bound to one page. */
export function pageTools(page) {
  return {
    path: () => new URL(page.url()).pathname,
    text: () => page.evaluate(() => document.body.innerText),
    storage: () => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)]))),
    waitPath: (p, timeout = 20000) => page.waitForFunction((p) => location.pathname === p, { timeout }, p),
    waitText: (t, timeout = 20000) => page.waitForFunction((t) => document.body.innerText.includes(t), { timeout }, t),
    /** Clicks the first button or link whose text starts with this. */
    clickText: (t) =>
      page.evaluate((t) => {
        const el = [...document.querySelectorAll("button,a")].find((b) => b.innerText.trim().startsWith(t));
        if (!el) throw new Error(`No button or link starting with "${t}"`);
        el.click();
      }, t),
    /** Replaces an input's text (a triple-click doesn't select a password field's text). */
    retype: async (el, value) => {
      await el.evaluate((e) => e.select());
      await el.type(value);
    },
    /** The recovery code shown on the page. */
    readCode: () =>
      page.evaluate(() => [...document.querySelectorAll("p")].map((p) => p.innerText.trim()).find((t) => /^[0-9A-Z]{4}(-[0-9A-Z]{4}){4}$/.test(t))),
  };
}

/** A fresh browser profile (no saved data), with console errors collected. */
export async function freshPage(browser, errors) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("dialog", (d) => d.accept());
  await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
  return { context, page };
}

/** Signs up on /signup and gets past the recovery code screen. Returns the code. */
export async function signUp(page, { name, password, next = "/chat", remember = false }) {
  const t = pageTools(page);
  await page.goto(`${BASE}/signup?next=${encodeURIComponent(next)}`, { waitUntil: "networkidle0" });
  if (name) await page.type("#signup-name", name);
  const fields = await page.$$('input[autocomplete="new-password"]');
  await fields[0].type(password);
  await fields[1].type(password);
  if (remember) await page.click('input[type="checkbox"]');
  await page.click('button[type="submit"]');
  await t.waitText("Save your recovery code");
  const code = await t.readCode();
  await page.click('input[type="checkbox"]');
  await t.clickText("Continue");
  await t.waitPath(next);
  return code;
}
