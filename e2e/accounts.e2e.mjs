// Sign-up with email confirmation, log-in, log-out, data saved to the account
// and shared across devices, importing old browser data, and the phone layout.
import { BASE, email, freshPage, logIn, pageTools, signUp, sse, wait } from "./helpers.mjs";

const PASSWORD = "study hard 2026";

function fakeAnswers(page, text) {
  return page.setRequestInterception(true).then(() =>
    page.on("request", (req) => {
      if (req.url().includes("/api/relay/") && req.url().endsWith("/chat/completions")) {
        return req.respond({ status: 200, contentType: "text/event-stream", body: sse(text) });
      }
      req.continue();
    }),
  );
}

export default async function accounts({ browser, check, errors }) {
  const asha = email("asha");
  const { context, page } = await freshPage(browser, errors);
  const t = pageTools(page);
  await fakeAnswers(page, "Mitochondria make ATP for the cell.");

  // 1. Signed out, the app sends you to log in.
  await page.goto(`${BASE}/chat`, { waitUntil: "networkidle0" });
  await t.waitPath("/login");
  check("a signed-out visit to /chat goes to log-in", page.url().includes("next=%2Fchat"));

  // 2. Someone who used SynqAI before accounts: plain data in this browser.
  await page.evaluate(() => {
    localStorage.setItem("synqai:keys", JSON.stringify({ groq: "gsk_FAKEKEY123456" }));
    localStorage.setItem("synqai:chat", JSON.stringify([{ id: "u1", role: "user", content: "What is osmosis?", createdAt: 1 }]));
  });

  // 3. Sign-up checks its fields before sending.
  await page.goto(`${BASE}/signup`, { waitUntil: "networkidle0" });
  await page.type("#name", "Asha");
  await page.type("#email", "not-an-email");
  await page.type("#password", "short");
  await page.click('button[type="submit"]');
  await t.waitText("valid email");
  check("sign-up refuses a bad email", true);

  // 4. Sign up, confirm by email, land in the app.
  await signUp(page, { name: "Asha", email: asha, password: PASSWORD });
  check("the emailed link confirms and opens the app", t.path() === "/chat");
  await t.waitText("What is osmosis?");
  check("old browser data moves into the account", true);
  const local = await t.storage();
  check("…and leaves this browser", !("synqai:chat" in local) && !("synqai:keys" in local), Object.keys(local).join(","));
  check("the sidebar shows who's logged in", (await t.text()).includes(asha));

  // 5. A new message is saved to the account.
  await page.type("#composer", "Explain mitochondria");
  await page.keyboard.press("Enter");
  await t.waitText("make ATP");
  await t.waitText("All changes saved");
  await page.reload({ waitUntil: "networkidle0" });
  await t.waitText("make ATP");
  check("a reload keeps you logged in, with your chat", t.path() === "/chat");

  // 6. Another device: the same account shows the same chat.
  const other = await freshPage(browser, errors);
  const o = pageTools(other.page);
  await other.page.goto(`${BASE}/login?next=%2Fchat`, { waitUntil: "networkidle0" });
  await logIn(other.page, { email: asha, password: "wrong password" });
  await o.waitText("don't match");
  check("a wrong password is refused", true);
  await other.page.reload({ waitUntil: "networkidle0" });
  await logIn(other.page, { email: asha, password: PASSWORD });
  await o.waitPath("/chat");
  await o.waitText("make ATP");
  check("another device sees the same chat after logging in", true);
  check("…and the same keys", JSON.stringify(await other.page.evaluate(() => fetch("/api/data").then((r) => r.json()))).includes("gsk_FAKEKEY"));

  // 7. A second student sees none of it.
  const ravi = email("ravi");
  const third = await freshPage(browser, errors);
  await signUp(third.page, { name: "Ravi", email: ravi, password: "another pass 1" });
  const raviText = await pageTools(third.page).text();
  check("another student's workspace is empty", !raviText.includes("osmosis") && !raviText.includes("mitochondria"));
  const raviData = await third.page.evaluate(() => fetch("/api/data").then((r) => r.json()));
  check("…and their API returns only their own data", !JSON.stringify(raviData).includes("gsk_FAKEKEY") && raviData.user.email !== asha);
  await third.context.close();

  // 8. Log out.
  await page.goto(`${BASE}/chat`, { waitUntil: "networkidle0" });
  await t.clickText("Log out");
  await t.waitPath("/login");
  check("log out goes to the log-in page", true);
  await page.goto(`${BASE}/settings`, { waitUntil: "networkidle0" });
  await t.waitPath("/login");
  check("after logging out, app pages need a log-in", !(await t.text()).includes("gsk_"));
  const res = await page.evaluate(() => fetch("/api/data").then((r) => r.json()));
  check("after logging out, the data API returns nothing", res.user === null && !("data" in res));
  check("the log-in form fills in the last email used here", (await page.$eval("#email", (e) => e.value)) === asha);

  // 9. Log in again: back to the page you were going to.
  await logIn(page, { email: asha, password: PASSWORD });
  await t.waitPath("/settings");
  check("logging in returns to the page you wanted", true);

  // 9b. Already logged in: the log-in and sign-up pages ask before going in.
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle0" });
  await t.waitText("Continue as");
  const chooser = await t.text();
  check("signed in, the log-in page shows who is logged in instead of going straight in", new URL(page.url()).pathname === "/login" && chooser.includes(asha));
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.includes("Continue as")).click());
  await t.waitPath("/chat");
  check("…and 'Continue as' opens the app", true);
  await page.goto(`${BASE}/signup`, { waitUntil: "networkidle0" });
  await t.waitText("Continue as");
  check("the sign-up page asks the same way", (await t.text()).includes("Create another account"));
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle0" });
  await t.waitText("Continue as");
  await t.clickText("Use another account");
  await page.waitForSelector("#email");
  const out = await page.evaluate(() => fetch("/api/data").then((r) => r.json()));
  check("'Use another account' logs out and shows an empty form", out.user === null && (await page.$eval("#email", (e) => e.value)) === "");
  await logIn(page, { email: asha, password: PASSWORD });
  await t.waitPath("/chat");

  // 10. Phone layout.
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
  await page.goto(`${BASE}/chat`, { waitUntil: "networkidle0" });
  await t.waitText("make ATP");
  check("no sideways scrolling on a phone", !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
  await page.click('button[aria-label="Open menu"]');
  await t.waitText("Leaderboard");
  await t.clickText("Usage");
  await t.waitPath("/dashboard");
  check("the phone menu navigates", true);
  await wait(200);

  await other.context.close();
  await context.close();
}
