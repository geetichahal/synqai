// Recovery codes: shown once at sign-up, never stored, reset a forgotten password with data kept,
// replaced from Settings, and given to accounts made before recovery codes existed.
import { BASE, freshPage, pageTools, wait } from "./helpers.mjs";

const CODE_SHAPE = /^[0-9A-Z]{4}(-[0-9A-Z]{4}){4}$/;

export default async function recovery({ browser, check, errors }) {
  const { context, page } = await freshPage(browser, errors);
  const t = pageTools(page);
  const continueDisabled = async () => !!(await page.$("button[disabled].w-full"));
  const logIn = async (password) => {
    await page.type('input[autocomplete="current-password"]', password);
    await page.click('button[type="submit"]');
  };
  const lockAndForgot = async () => {
    await page.click('button[aria-label="Lock SynqAI"]');
    await t.waitPath("/login");
    await t.waitText("Welcome back");
    await t.clickText("Forgot your password?");
    await t.waitText("Use my recovery code");
    await t.clickText("Use my recovery code");
    await t.waitText("Set a new password");
  };
  const recover = async (code, newPassword) => {
    const field = await page.$("#recovery-code");
    await t.retype(field, code);
    const pw = await page.$$('input[autocomplete="new-password"]');
    await t.retype(pw[0], newPassword);
    await t.retype(pw[1], newPassword);
    await page.click('button[type="submit"]');
  };

  // 1. Sign up: the code is shown once, and must be saved before going on.
  await page.goto(`${BASE}/`, { waitUntil: "networkidle0" });
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem("synqai:chat", JSON.stringify([{ id: "u1", role: "user", content: "What is osmosis?", createdAt: 1 }]));
  });
  await page.goto(`${BASE}/signup?next=%2Fchat`, { waitUntil: "networkidle0" });
  check("sign-up mentions the recovery code", (await t.text()).includes("recovery code to save"));
  await page.type("#signup-name", "Asha");
  const pw = await page.$$('input[autocomplete="new-password"]');
  await pw[0].type("Study-hard-2026!");
  await pw[1].type("Study-hard-2026!");
  await page.click('button[type="submit"]');
  await t.waitText("Save your recovery code");
  const code1 = await t.readCode();
  check("a recovery code is shown after sign-up", CODE_SHAPE.test(code1 ?? ""), code1);
  check("Continue stays off until “I've saved it” is ticked", await continueDisabled());
  const disk = JSON.stringify(await t.storage());
  check("the code isn't stored anywhere", !disk.includes(code1) && !disk.includes(code1.replace(/-/g, "")));
  check("the account uses the recovery-code format", JSON.parse(await page.evaluate(() => localStorage.getItem("synqai:vault"))).v === 2);
  await page.click('input[type="checkbox"]');
  await t.clickText("Continue");
  await t.waitPath("/chat");
  await t.waitText("What is osmosis?");
  check("Continue goes on to the app, data intact", true);

  // 2. Forgot password: a wrong code, then the right one typed messily.
  await lockAndForgot();
  await recover("AAAA-BBBB-CCCC-DDDD-EEEE", "brand-new-pass-1");
  await t.waitText("recovery code isn't right");
  check("a wrong code is refused", true);
  await recover(" " + code1.toLowerCase().replace(/-/g, " ") + " ", "brand-new-pass-1");
  await t.waitPath("/chat");
  await t.waitText("What is osmosis?");
  check("the right code (typed messily) sets a new password, data kept", true);

  // 3. The new password works, the old one doesn't.
  await page.click('button[aria-label="Lock SynqAI"]');
  await t.waitPath("/login");
  await t.waitText("Welcome back");
  await logIn("Study-hard-2026!");
  await t.waitText("isn't right");
  check("the forgotten password no longer works", true);
  await t.retype(await page.$('input[autocomplete="current-password"]'), "brand-new-pass-1");
  await page.click('button[type="submit"]');
  await t.waitPath("/chat");
  check("the new password works", true);

  // 4. Settings: a new code needs the password, and replaces the old one.
  await page.goto(`${BASE}/settings`, { waitUntil: "networkidle0" });
  await t.waitText("Make a new recovery code");
  const acct = await page.$("#account");
  const codePassword = (await acct.$$('input[autocomplete="current-password"]'))[1];
  await codePassword.type("wrong-password");
  await t.clickText("Make a new recovery code");
  await t.waitText("Your password isn't right.");
  check("a new code needs the right password", true);
  await t.retype(codePassword, "brand-new-pass-1");
  await t.clickText("Make a new recovery code");
  await t.waitText("Your new recovery code");
  const code2 = await t.readCode();
  check("Settings makes a different code", CODE_SHAPE.test(code2 ?? "") && code2 !== code1, code2);
  await page.click('#account input[type="checkbox"]');
  await t.clickText("Done");
  await wait(300);

  // 5. Changing the password is quick, and the code still works after it.
  const fields = await acct.$$('input[type="password"]');
  await fields[0].type("brand-new-pass-1");
  await fields[1].type("third-password-3");
  await fields[2].type("third-password-3");
  const started = Date.now();
  await t.clickText("Change password");
  await t.waitText("Password changed");
  check("a password change takes under 3 seconds (nothing re-encrypted)", Date.now() - started < 3000, `${Date.now() - started} ms`);
  await lockAndForgot();
  await recover(code1, "fourth-password-4");
  await t.waitText("recovery code isn't right");
  check("the replaced code no longer works", true);
  await recover(code2, "fourth-password-4");
  await t.waitPath("/settings");
  await page.goto(`${BASE}/chat`, { waitUntil: "networkidle0" });
  await t.waitText("What is osmosis?");
  check("the new code works after a password change", true);

  // 6. An account made before recovery codes (format 1) gets one at its next log-in.
  await page.evaluate(async () => {
    localStorage.clear();
    const enc = new TextEncoder();
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const base = await crypto.subtle.importKey("raw", enc.encode("old-account-pass"), "PBKDF2", false, ["deriveKey"]);
    const key = await crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 600000 }, base, { name: "AES-GCM", length: 256 }, false, [
      "encrypt",
      "decrypt",
    ]);
    const seal = async (text, label) => {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(label) }, key, enc.encode(text)));
      const out = new Uint8Array(12 + sealed.length);
      out.set(iv);
      out.set(sealed, 12);
      return "v1." + btoa(String.fromCharCode(...out));
    };
    const b64 = (b) => btoa(String.fromCharCode(...b));
    const check = await seal("SynqAI vault: password ok", "synqai:vault-check");
    localStorage.setItem("synqai:vault", JSON.stringify({ v: 1, name: "Ravi", salt: b64(salt), iterations: 600000, check, createdAt: 1 }));
    const chat = [{ id: "u9", role: "user", content: "Old account question about enzymes", createdAt: 1 }];
    localStorage.setItem("synqai:enc:chat", await seal(JSON.stringify(chat), "synqai:chat"));
    for (const d of (await indexedDB.databases?.()) ?? []) indexedDB.deleteDatabase(d.name);
  });
  await page.goto(`${BASE}/login?next=%2Fchat`, { waitUntil: "networkidle0" });
  await t.waitText("Welcome back, Ravi");
  await t.clickText("Forgot your password?");
  await wait(300);
  const forgotText = await t.text();
  check("an old account explains it has no code yet", forgotText.includes("made before recovery codes") && !forgotText.includes("Use my recovery code"));
  await t.clickText("Cancel");
  await logIn("old-account-pass");
  await t.waitText("New: a recovery code");
  const code3 = await t.readCode();
  check("an old account gets a code at log-in", CODE_SHAPE.test(code3 ?? ""));
  check("its Continue also waits for “I've saved it”", await continueDisabled());
  check("the old account is upgraded", JSON.parse(await page.evaluate(() => localStorage.getItem("synqai:vault"))).v === 2);
  await page.click('input[type="checkbox"]');
  await t.clickText("Continue");
  await t.waitPath("/chat");
  await t.waitText("Old account question about enzymes");
  check("the old account's data is kept", true);
  await lockAndForgot();
  await recover(code3, "ravi-new-pass-5");
  await t.waitPath("/chat");
  await t.waitText("Old account question about enzymes");
  check("the upgraded account can recover with its code", true);

  // 7. Phone layout of the code screen.
  await page.evaluate(() => localStorage.clear());
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
  await page.goto(`${BASE}/signup`, { waitUntil: "networkidle0" });
  const phone = await page.$$('input[autocomplete="new-password"]');
  await phone[0].type("Phone-pass-2026");
  await phone[1].type("Phone-pass-2026");
  await page.click('button[type="submit"]');
  await t.waitText("Save your recovery code");
  check("no sideways scrolling on a phone", !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)));

  await context.close();
}
