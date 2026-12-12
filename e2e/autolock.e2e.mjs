// Locking after 30 minutes without use, and "keep me logged in" for 7 days.
// The page's clock is moved 31 minutes ahead, then the test waits for the 30-second idle check.
import { freshPage, pageTools, signUp, wait } from "./helpers.mjs";

async function afterIdle(browser, errors, remember) {
  const { context, page } = await freshPage(browser, errors);
  await signUp(page, { password: "Study-hard-2026!", next: "/dashboard", remember });
  await wait(500);
  await page.evaluate(() => {
    const real = Date.now;
    Date.now = () => real() + 31 * 60_000;
  });
  await wait(33_000);
  const where = pageTools(page).path();
  await context.close();
  return where;
}

export default async function autolock({ browser, check, errors }) {
  // One after the other: a background tab's timers can be slowed down, which would make this flaky.
  const session = await afterIdle(browser, errors, false);
  const remembered = await afterIdle(browser, errors, true);
  check("locks after 30 minutes without use", session === "/login", `ended on ${session}`);
  check("“keep me logged in” stays open", remembered === "/dashboard", `ended on ${remembered}`);
}
