// Sign-up, encryption on disk, log-in, locking (also in other tabs), password change, erase, and no-password use.
import { BASE, freshPage, pageTools, sse, wait } from "./helpers.mjs";

const PASSWORD = "Study-hard-2026!";
const NEW_PASSWORD = "new-pass-phrase-9";

export default async function account({ browser, check, errors }) {
  const { context, page } = await freshPage(browser, errors);
  const t = pageTools(page);

  // Answers are faked at the relay, so a message can be sent without a real key.
  await page.setRequestInterception(true);
  page.on("request", (req) => {
    if (req.url().includes("/api/relay/") && req.url().endsWith("/chat/completions")) {
      return req.respond({ status: 200, contentType: "text/event-stream", body: sse("Mitochondria make ATP for the cell.") });
    }
    req.continue();
  });

  // 1. A student who used SynqAI before signing up: plain data, and a fake key.
  await page.goto(`${BASE}/`, { waitUntil: "networkidle0" });
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem("synqai:keys", JSON.stringify({ groq: "gsk_FAKEKEY123456" }));
    localStorage.setItem("synqai:chat", JSON.stringify([{ id: "u1", role: "user", content: "What is osmosis?", createdAt: 1 }]));
  });
  await page.goto(`${BASE}/chat`, { waitUntil: "networkidle0" });
  await t.waitPath("/signup");
  check("a first visit to /chat goes to sign-up", t.path() === "/signup");
  check("sign-up says existing data gets encrypted too", (await t.text()).includes("will be encrypted too"));

  // 2. Password rules.
  await page.type("#signup-name", "Asha");
  const pw = await page.$$('input[autocomplete="new-password"]');
  await pw[0].type("short");
  await pw[1].type("short");
  await page.click('button[type="submit"]');
  await wait(200);
  check("a short password is refused", (await t.text()).includes("at least 8 characters"));
  await t.retype(pw[0], PASSWORD);
  await t.retype(pw[1], PASSWORD + "?");
  await page.click('button[type="submit"]');
  await wait(200);
  check("mismatched passwords are refused", (await t.text()).includes("don't match"));
  await t.retype(pw[1], PASSWORD);
  await page.click('button[type="submit"]');
  await t.waitText("Save your recovery code");
  await page.click('input[type="checkbox"]');
  await t.clickText("Continue");
  await t.waitPath("/chat");
  await t.waitText("What is osmosis?");
  check("after sign-up, the old chat is still there", true);

  // 3. What's on disk.
  let store = await t.storage();
  const disk = JSON.stringify(store);
  check("plain copies are removed", !("synqai:keys" in store) && !("synqai:chat" in store), Object.keys(store).join(", "));
  check("encrypted copies exist", "synqai:enc:keys" in store && "synqai:enc:chat" in store);
  check("the API key and chat aren't readable on disk", !disk.includes("gsk_FAKEKEY") && !disk.includes("osmosis"));
  check("the password isn't on disk", !disk.includes(PASSWORD));
  check("the first name is kept for “Welcome back”", JSON.parse(store["synqai:vault"]).name === "Asha");

  // 4. A new message is saved encrypted.
  await page.type("#composer", "Explain mitochondria");
  await page.keyboard.press("Enter");
  await t.waitText("make ATP");
  await wait(800);
  store = await t.storage();
  check(
    "a new message is saved encrypted",
    !JSON.stringify(store).includes("mitochondria") && !JSON.stringify(store).includes("ATP") && !("synqai:chat" in store),
  );

  // 5. A reload stays logged in.
  await page.reload({ waitUntil: "networkidle0" });
  await t.waitText("make ATP");
  check("a reload keeps you logged in, with your data", t.path() === "/chat");

  // 6. A second tab shares the log-in; locking one locks both.
  const tab2 = await context.newPage();
  await tab2.goto(`${BASE}/dashboard`, { waitUntil: "networkidle0" });
  await wait(800);
  check("a second tab is logged in too", new URL(tab2.url()).pathname === "/dashboard");
  await page.bringToFront();
  await page.click('button[aria-label="Lock SynqAI"]');
  await t.waitPath("/login");
  check("the lock button goes to log-in", t.path() === "/login");
  await tab2.waitForFunction(() => location.pathname === "/login", { timeout: 10000 }).catch(() => {});
  check("the other tab locks too", new URL(tab2.url()).pathname === "/login", tab2.url());
  await tab2.close();
  await t.waitText("Welcome back");
  check("log-in greets by name", (await t.text()).includes("Welcome back, Asha"));

  // 7. Locked pages show nothing.
  await page.goto(`${BASE}/settings`, { waitUntil: "networkidle0" });
  await t.waitPath("/login");
  check("a locked page sends you to log-in, then back", page.url().includes("next=%2Fsettings"));
  check("no data shows while locked", !(await t.text()).includes("gsk_"));

  // 8. Wrong, then right password.
  await page.type('input[autocomplete="current-password"]', "wrong-password");
  await page.click('button[type="submit"]');
  await t.waitText("isn't right");
  check("a wrong password is refused", true);
  await t.retype(await page.$('input[autocomplete="current-password"]'), PASSWORD);
  await page.click('button[type="submit"]');
  await t.waitPath("/settings");
  check("the right password returns to the page you were on", t.path() === "/settings");
  await t.waitText("Logged in as Asha");

  // 9. Change password.
  const acct = await page.$("#account");
  const fields = await acct.$$('input[type="password"]');
  await fields[0].type(PASSWORD);
  await fields[1].type(NEW_PASSWORD);
  await fields[2].type(NEW_PASSWORD);
  await (await acct.$('button[type="submit"]')).click();
  await t.waitText("Password changed");
  check("the password can be changed", true);
  await page.click('button[aria-label="Lock SynqAI"]');
  await t.waitPath("/login");
  await t.waitText("Welcome back");
  await page.type('input[autocomplete="current-password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await t.waitText("isn't right");
  check("the old password stops working", true);
  await t.retype(await page.$('input[autocomplete="current-password"]'), NEW_PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForFunction(() => location.pathname !== "/login", { timeout: 15000 });
  await page.goto(`${BASE}/chat`, { waitUntil: "networkidle0" });
  await t.waitText("make ATP");
  check("the new password opens the same data", true);

  // 10. Lost password and code: erase and start again.
  await page.click('button[aria-label="Lock SynqAI"]');
  await t.waitPath("/login");
  await t.waitText("Welcome back");
  await t.clickText("Forgot your password?");
  await t.waitText("Lost the code too?");
  await t.clickText("Lost the code too?");
  await t.waitText("Yes, erase everything");
  await t.clickText("Yes, erase everything");
  await t.waitPath("/signup");
  store = await t.storage();
  const left = Object.keys(store).filter((k) => k !== "synqai:theme");
  check("erasing leaves no SynqAI data", left.length === 0, left.join(", "));

  // 11. Use without a password.
  await t.clickText("Use without a password");
  await t.waitPath("/chat");
  await page.goto(`${BASE}/settings`, { waitUntil: "networkidle0" });
  await t.waitText("Add a password");
  check("without a password, Settings offers to add one", t.path() === "/settings");
  check("without a password, there's no lock button", !(await page.$('button[aria-label="Lock SynqAI"]')));

  // 12. Phone layout.
  await page.evaluate(() => localStorage.clear());
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
  await page.goto(`${BASE}/signup`, { waitUntil: "networkidle0" });
  check("no sideways scrolling on a phone", !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)));

  await context.close();
}
