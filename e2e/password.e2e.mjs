// Forgotten password (emailed reset link), changing the password, and deleting the account.
import { BASE, email, freshPage, lastLink, logIn, pageTools, signUp } from "./helpers.mjs";

export default async function password({ browser, check, errors }) {
  const me = email("meera");
  const { context, page } = await freshPage(browser, errors);
  const t = pageTools(page);
  await signUp(page, { name: "Meera", email: me, password: "first password 1" });
  // Data to prove it survives a reset.
  await page.evaluate(() => fetch("/api/data/chat", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify([{ id: "1", role: "user", content: "keep this note", createdAt: 1 }]) }));

  // A second device, logged in, to see it signed out by the reset.
  const other = await freshPage(browser, errors);
  await other.page.goto(`${BASE}/login`, { waitUntil: "networkidle0" });
  await logIn(other.page, { email: me, password: "first password 1" });
  await pageTools(other.page).waitPath("/chat");

  // 1. Forgot password.
  await t.clickText("Log out");
  await t.waitPath("/login");
  await t.clickText("Forgot password?");
  await t.waitPath("/forgot-password");
  await page.type("#email", me);
  await page.click('button[type="submit"]');
  await t.waitText("reset link is on its way");
  check("asking for a reset link confirms without saying if the account exists", true);

  // An unknown address gets the same answer.
  await page.goto(`${BASE}/forgot-password`, { waitUntil: "networkidle0" });
  await page.type("#email", "nobody-here@example.com");
  await page.click('button[type="submit"]');
  await t.waitText("reset link is on its way");
  check("an unknown email gets the same answer", true);

  // 2. Follow the emailed link, set a new password.
  const link = await lastLink(me, "Reset your SynqAI password");
  await page.goto(link, { waitUntil: "networkidle0" });
  await t.waitPath("/reset-password");
  await t.waitText("Choose a new password");
  check("the emailed link opens the reset page", page.url().includes("token="));
  const resetUrl = page.url();
  await page.type("#new-password", "second password 2");
  await page.type("#confirm-password", "different one 2");
  await page.click('button[type="submit"]');
  await t.waitText("don't match");
  check("mismatched passwords are caught", true);
  await t.retype(await page.$("#confirm-password"), "second password 2");
  await page.click('button[type="submit"]');
  await t.waitText("Password changed");
  check("the password is reset", t.path() === "/login");

  // 3. The link works once.
  await page.goto(resetUrl, { waitUntil: "networkidle0" });
  await page.type("#new-password", "third password 3");
  await page.type("#confirm-password", "third password 3");
  await page.click('button[type="submit"]');
  await t.waitText("already used");
  check("a reset link can't be used twice", true);

  // 4. Other devices are signed out; old password fails, new one works, data kept.
  const otherData = await other.page.evaluate(() => fetch("/api/data").then((r) => r.json()));
  check("resetting signs out other devices", otherData.user === null);
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle0" });
  await logIn(page, { email: me, password: "first password 1" });
  await t.waitText("don't match");
  check("the old password stops working", true);
  await page.reload({ waitUntil: "networkidle0" });
  await logIn(page, { email: me, password: "second password 2" });
  await t.waitPath("/chat");
  await t.waitText("keep this note");
  check("the new password opens the same data", true);

  // 5. Change password in Settings.
  await page.goto(`${BASE}/settings`, { waitUntil: "networkidle0" });
  await t.waitText("Change password");
  await page.type('input[aria-label="Current password"]', "wrong one");
  await page.type('input[aria-label="New password"]', "fourth password 4");
  await t.clickText("Change password");
  await t.waitText("isn't right");
  check("changing needs the right current password", true);
  await t.retype(await page.$('input[aria-label="Current password"]'), "second password 2");
  await t.clickText("Change password");
  await t.waitText("Other devices were logged out");
  check("the password can be changed in Settings", true);

  // 6. Delete the account.
  await t.clickText("Delete account…");
  await page.type('input[aria-label="Your password"]', "fourth password 4");
  await t.clickText("Delete forever");
  await t.waitText("were deleted");
  check("deleting the account logs out and confirms", t.path() === "/login");
  await logIn(page, { email: me, password: "fourth password 4" });
  await t.waitText("don't match");
  check("a deleted account can't log in", true);

  await other.context.close();
  await context.close();
}
