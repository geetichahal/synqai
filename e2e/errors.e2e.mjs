// The terms page and its links, and crash reporting from a real browser:
// a crash is sent to /api/errors, scrubbed before it leaves the page, and sent once.
import { BASE, freshPage, pageTools, wait } from "./helpers.mjs";

export default async function errorsSuite({ browser, check, errors }) {
  const { context, page } = await freshPage(browser, errors);
  const t = pageTools(page);

  // 1. Terms page, linked from the footer and the sign-up form.
  await page.goto(`${BASE}/`, { waitUntil: "networkidle0" });
  await page.evaluate(() => [...document.querySelectorAll("footer a")].find((a) => a.textContent.trim() === "Terms")?.click());
  await t.waitPath("/terms");
  check("the footer links to the terms page", page.url().endsWith("/terms"));
  const terms = await page.evaluate(() => document.body.innerText);
  check("the terms page explains keys, fair use and AI mistakes", /Your keys and the AI providers/.test(terms) && /Fair use/.test(terms) && /AI answers can be wrong/.test(terms));

  await page.goto(`${BASE}/signup`, { waitUntil: "networkidle0" });
  const signupLinks = await page.evaluate(() => [...document.querySelectorAll("form a")].map((a) => a.getAttribute("href")));
  check("sign-up says creating an account means agreeing to the terms", signupLinks.includes("/terms") && signupLinks.includes("/privacy"));

  // 2. A crash. This page's console errors are expected, so they go to a separate list.
  const crash = await freshPage(browser, []);
  const reports = [];
  crash.page.on("request", (req) => req.url().endsWith("/api/errors") && reports.push({ body: req.postData() ?? "" }));
  const statuses = [];
  crash.page.on("response", (res) => res.url().endsWith("/api/errors") && statuses.push(res.status()));
  await crash.page.goto(`${BASE}/login?next=%2Fchat`, { waitUntil: "networkidle0" });

  const fakeKey = "gsk_e2eFAKEabcdefghijklmnop";
  // Delivered the way an uncaught error reaches the page. (A throw from a test script would be
  // reported by Chrome as "Script error." with no details, which SynqAI rightly ignores.)
  const crashWith = (message) => window.dispatchEvent(new ErrorEvent("error", { error: new Error(message), message }));
  const message = `E2E crash check with ${fakeKey} for someone@example.com`;
  await crash.page.evaluate(crashWith, message);
  await crash.page.evaluate(crashWith, message); // the same error again
  await crash.page.evaluate(crashWith, "Failed to fetch"); // noise: being offline
  await wait(1500);

  check("a crash in the page is reported", reports.length >= 1, `${reports.length} reports`);
  check("the server accepts the report", statuses[0] === 204, `status ${statuses[0]}`);
  check("the same crash is only reported once per page", reports.length === 1, `${reports.length} reports`);
  const body = reports[0]?.body ?? "";
  check("keys and emails are removed before the report leaves the browser", body.includes("[key]") && body.includes("[email]") && !body.includes(fakeKey) && !body.includes("someone@example.com"));
  check("the report has the path but not the ?next= query", /"path":"\/login"/.test(body) && !body.includes("next="));

  // 3. A malformed report is refused (on the crash page, whose console errors are expected).
  const status = await crash.page.evaluate(async () => {
    const res = await fetch("/api/errors", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    return res.status;
  });
  check("a report without a message is refused", status === 400, `status ${status}`);

  await crash.context.close();
  await context.close();
}
