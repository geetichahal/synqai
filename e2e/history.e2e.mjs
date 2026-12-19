// Chat history: chats are saved, listed, reopened, renamed, pinned, searched and
// deleted; each opens on another device; switching waits while an answer is
// being written; and an answer lands in the chat it was asked in.
import { BASE, email, freshPage, logIn, pageTools, signUp, sse, wait } from "./helpers.mjs";

const PASSWORD = "history test 2026";

/** Fakes the AI: answers after `delayMs`, naming the question it answers. */
function fakeAnswers(page, delayMs = 0) {
  return page.setRequestInterception(true).then(() =>
    page.on("request", (req) => {
      if (req.url().includes("/api/relay/") && req.url().endsWith("/chat/completions")) {
        const body = JSON.parse(req.postData() || "{}");
        const question = body.messages?.filter((m) => m.role === "user").at(-1)?.content ?? "";
        const reply = () => req.respond({ status: 200, contentType: "text/event-stream", body: sse(`Answer about: ${question}`) });
        return page.slowAnswers ? setTimeout(reply, page.slowAnswers) : reply();
      }
      req.continue();
    }),
  ).then(() => {
    page.slowAnswers = delayMs;
  });
}

const titles = (page) => page.$$eval('nav[aria-label="Saved chats"] li > div > button:first-child', (bs) => [...new Set(bs.map((b) => b.innerText.trim()))]);
const openTitle = (page) => page.$eval('nav[aria-label="Saved chats"] [aria-current="page"]', (b) => b.innerText.trim()).catch(() => null);

async function ask(page, t, text) {
  const box = await page.waitForSelector("textarea");
  await box.type(text);
  await page.keyboard.press("Enter");
  await t.waitText(`Answer about: ${text}`);
  await wait(700); // the save to the account is debounced
}

async function openOptions(page, title) {
  await page.click(`[aria-label="Options for ${title}"]`);
  await page.waitForSelector('[role="menu"]');
}

export default async function history({ browser, check, errors }) {
  const who = email("history");
  const { context, page } = await freshPage(browser, errors);
  const t = pageTools(page);
  await fakeAnswers(page);
  await signUp(page, { name: "Ravi", email: who, password: PASSWORD });
  await page.evaluate(() => fetch("/api/data/keys", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ groq: "gsk_FAKEKEY123456" }) }));
  await page.reload({ waitUntil: "networkidle0" });

  // 1. A first question makes the first saved chat.
  check("an empty account shows the 'chats are saved here' hint", (await t.text()).includes("Your chats are saved here"));
  await ask(page, t, "What is osmosis?");
  check("the chat appears in the sidebar, named after the question", (await titles(page)).includes("What is osmosis?"), (await titles(page)).join(" | "));

  // 2. New chat keeps the old one.
  await t.clickText("New chat");
  await t.waitText("Every free AI.");
  check("New chat shows an empty screen", !(await t.text()).includes("Answer about: What is osmosis?"));
  await ask(page, t, "Explain the TCP handshake");
  const both = await titles(page);
  check("both chats are listed, newest first", both[0] === "Explain the TCP handshake" && both.includes("What is osmosis?"), both.join(" | "));

  // 3. Reopen the first one.
  await t.clickText("What is osmosis?");
  await t.waitText("Answer about: What is osmosis?");
  check("clicking a chat opens it", !(await t.text()).includes("Answer about: Explain the TCP handshake"));
  check("…and marks it as open in the list", (await openTitle(page)) === "What is osmosis?");
  await wait(700); // which chat is open is saved a moment later, like every change

  // 4. After a reload: same chat open, both still listed; chats aren't in the start-up download.
  await page.reload({ waitUntil: "networkidle0" });
  await t.waitText("Answer about: What is osmosis?");
  check("a reload reopens the same chat", (await titles(page)).length === 2);
  const start = await page.evaluate(() => fetch("/api/data").then((r) => r.json()));
  check("the start-up load has the list but not the chats themselves", "chats" in start.data && !Object.keys(start.data).some((k) => k.startsWith("chat:")));

  // 5. Rename.
  await openOptions(page, "What is osmosis?");
  await t.clickText("Rename");
  const input = await page.waitForSelector('input[aria-label="Chat name"]');
  await t.retype(input, "Biology: osmosis");
  await page.keyboard.press("Enter");
  await wait(700);
  check("rename changes the name", (await titles(page)).includes("Biology: osmosis"));

  // 6. Pin.
  await openOptions(page, "Explain the TCP handshake");
  await t.clickText("Pin to top");
  await wait(300);
  const groups = await page.$$eval('nav[aria-label="Saved chats"] h3', (hs) => hs.map((h) => h.innerText.trim()));
  check("a pinned chat goes under Pinned", groups[0].toLowerCase() === "pinned", groups.join(", "));

  // 7. Search.
  const search = await page.$('input[type="search"]');
  await search.type("tcp");
  await wait(200);
  check("search finds a chat by its words", JSON.stringify(await titles(page)) === JSON.stringify(["Explain the TCP handshake"]), (await titles(page)).join(" | "));
  await t.retype(search, "zzzz");
  await wait(200);
  check("search says when nothing matches", (await t.text()).includes("No chats match"));
  await t.retype(search, "");
  await search.evaluate((e) => {
    e.value = "";
    e.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.reload({ waitUntil: "networkidle0" });
  await wait(500);

  // 8. Another device: same list; a chat opens there (fetched when opened).
  const other = await freshPage(browser, errors);
  const o = pageTools(other.page);
  await other.page.goto(`${BASE}/login?next=%2Fchat`, { waitUntil: "networkidle0" });
  await logIn(other.page, { email: who, password: PASSWORD });
  await o.waitPath("/chat");
  await wait(800);
  const otherTitles = await titles(other.page);
  check("another device lists the same chats, with the new name", otherTitles.includes("Biology: osmosis") && otherTitles.includes("Explain the TCP handshake"), otherTitles.join(" | "));
  await o.clickText("Explain the TCP handshake");
  await o.waitText("Answer about: Explain the TCP handshake");
  check("…and opens one, loading it from the account", true);
  await other.context.close();

  // 9. While an answer is being written, other chats wait; the answer lands in its own chat.
  page.slowAnswers = 2500;
  await t.clickText("Biology: osmosis");
  await t.waitText("Answer about: What is osmosis?");
  const box = await page.waitForSelector("textarea");
  await box.type("And diffusion?");
  await page.keyboard.press("Enter");
  await wait(400);
  const locked = await page.$eval('nav[aria-label="Saved chats"] li > div > button:first-child:not([aria-current])', (b) => b.disabled);
  check("other chats can't be opened while an answer is being written", locked);
  await t.clickText("Usage"); // leave the chat page mid-answer
  await t.waitPath("/dashboard");
  await wait(3000);
  await t.clickText("Chat");
  await t.waitText("Answer about: And diffusion?");
  check("an answer finished while away lands in the chat it was asked in", (await t.text()).includes("Answer about: What is osmosis?"));
  page.slowAnswers = 0;

  // 10. Delete.
  const before = await page.evaluate(() => fetch("/api/data").then((r) => r.json()));
  const list = JSON.parse(before.data.chats).list;
  const doomed = list.find((c) => c.title === "Biology: osmosis").id;
  await openOptions(page, "Biology: osmosis");
  await t.clickText("Delete");
  await page.waitForFunction(() => document.body.innerText.includes("can't be undone"));
  await page.$$eval('[role="menu"] button', (bs) => bs.find((b) => b.innerText.trim() === "Delete").click());
  await wait(900);
  check("delete removes it from the list and opens a new chat", !(await titles(page)).includes("Biology: osmosis") && (await t.text()).includes("Every free AI."));
  // Asked from outside the page, so the expected 404 isn't logged as a page error.
  const cookie = (await page.cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
  const gone = (await fetch(`${BASE}/api/data/chat:${doomed}`, { headers: { cookie } })).status;
  check("…and from the account", gone === 404, `GET returned ${gone}`);

  // 11. Phone: the list is in the menu.
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
  await page.reload({ waitUntil: "networkidle0" });
  await page.click('[aria-label="Open menu"]');
  await wait(400);
  const phoneTitles = await page.$$eval('[role="dialog"] nav[aria-label="Saved chats"] li', (lis) => lis.map((l) => l.innerText.trim()));
  check("on a phone, the menu lists the chats", phoneTitles.some((x) => x.includes("Explain the TCP handshake")), phoneTitles.join(" | "));
  await page.$$eval('[role="dialog"] nav[aria-label="Saved chats"] li > div > button:first-child', (bs) => bs[0].click());
  await wait(600);
  check("…and tapping one opens it and closes the menu", !(await page.$('[role="dialog"]')) && (await t.text()).includes("Answer about: Explain the TCP handshake"));

  await context.close();
}
