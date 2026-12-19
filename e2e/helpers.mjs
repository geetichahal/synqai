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
  };
}

/** A fresh browser profile (no saved data), with console errors collected. */
export async function freshPage(browser, errors) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    // A refused log-in (wrong password, rate limit) shows as a failed request: that's the test, not a bug.
    if (m.text().startsWith("Failed to load resource") && m.location()?.url?.includes("/api/auth/")) return;
    errors.push(m.text());
  });
  // Each test browser looks like its own visitor, so the log-in rate limit (per address) isn't
  // shared by every test. Only a local server honours this; on Vercel the real address is used.
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("dialog", (d) => d.accept());
  await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
  return { context, page };
}

/**
 * The emails the app "sent". A local test server writes them to .data/outbox.jsonl
 * (MAIL_OUTBOX=1, no SMTP), so the tests can follow confirmation and reset links.
 */
export const OUTBOX = process.env.OUTBOX_FILE || ".data/outbox.jsonl";

export async function lastLink(to, subject) {
  const { readFile } = await import("node:fs/promises");
  for (let i = 0; i < 40; i++) {
    try {
      const mails = (await readFile(OUTBOX, "utf8")).trim().split("\n").map((l) => JSON.parse(l));
      const mail = mails.filter((m) => m.to === to && m.subject.includes(subject)).at(-1);
      const link = mail?.text.match(/https?:\/\/\S+/)?.[0];
      if (link) return link.replace(/^https?:\/\/[^/]+/, BASE);
    } catch {
      // not written yet
    }
    await wait(250);
  }
  throw new Error(`No "${subject}" email to ${to} in ${OUTBOX}`);
}

/** A unique address per run, so the tests can run again on the same database. */
export const email = (name) => `${name}.${Date.now().toString(36)}@example.com`;

/** Signs up through the page, then follows the emailed confirmation link. Ends signed in on `next`. */
export async function signUp(page, { name, email, password, next = "/chat" }) {
  const t = pageTools(page);
  await page.goto(`${BASE}/signup?next=${encodeURIComponent(next)}`, { waitUntil: "networkidle0" });
  await page.type("#name", name);
  await page.type("#email", email);
  await page.type("#password", password);
  await page.click('button[type="submit"]');
  await t.waitText("Check your inbox");
  await page.goto(await lastLink(email, "Confirm your email"), { waitUntil: "networkidle0" });
  await t.waitPath(next);
}

/** Logs in through the page. */
export async function logIn(page, { email, password }) {
  // The last email used here may be filled in already: clear it first.
  const filled = await page.$eval("#email", (e) => e.value.length);
  await page.click("#email");
  await page.keyboard.press("End");
  for (let i = 0; i < filled; i++) await page.keyboard.press("Backspace");
  await page.type("#email", email);
  await page.type("#password", password);
  await page.click('button[type="submit"]');
}
