// Runs the browser tests against a running SynqAI.
//
//   npm run build && npm start        (in one terminal)
//   npm run test:e2e                  (in another; tests http://localhost:3000)
//   BASE_URL=https://synqai-nu.vercel.app npm run test:e2e
//
// Each suite uses fresh browser profiles and fake API keys; AI replies are faked,
// so no real provider is called. Accounts need the emails, so the app under test
// must write them to .data/outbox.jsonl: a local server started with
//   ALLOW_LOCAL_DB=1 MAIL_OUTBOX=1 npm start
// Pass suite names to run only some: npm run test:e2e -- password
import puppeteer from "puppeteer-core";
import { BASE, chromePath } from "./helpers.mjs";
import accounts from "./accounts.e2e.mjs";
import password from "./password.e2e.mjs";
import history from "./history.e2e.mjs";
import errorsSuite from "./errors.e2e.mjs";

const SUITES = { accounts, password, history, errors: errorsSuite };
const wanted = process.argv.slice(2).filter((a) => a in SUITES);
const names = wanted.length ? wanted : Object.keys(SUITES);

try {
  const res = await fetch(`${BASE}/login`);
  if (!res.ok) throw new Error(`status ${res.status}`);
} catch (e) {
  console.error(`Can't reach ${BASE} (${e.message}). Start the app first (npm run build && npm start), or set BASE_URL.`);
  process.exit(1);
}

console.log(`Testing ${BASE}\n`);
const browser = await puppeteer.launch({ executablePath: chromePath(), headless: true });
let failed = 0;
let passed = 0;

for (const name of names) {
  const results = [];
  const errors = [];
  const check = (label, ok, detail = "") => results.push({ label, ok: !!ok, detail });
  const started = Date.now();
  try {
    await SUITES[name]({ browser, check, errors });
  } catch (e) {
    results.push({ label: "stopped early", ok: false, detail: e?.message || String(e) });
  }
  if (errors.length) results.push({ label: "no browser console errors", ok: false, detail: errors.slice(0, 3).join(" | ") });

  const bad = results.filter((r) => !r.ok);
  console.log(`${bad.length ? "✗" : "✓"} ${name}: ${results.length - bad.length}/${results.length} checks (${((Date.now() - started) / 1000).toFixed(0)}s)`);
  for (const r of results) {
    if (!r.ok || process.env.VERBOSE) console.log(`   ${r.ok ? "pass" : "FAIL"}  ${r.label}${r.detail ? `  (${r.detail})` : ""}`);
  }
  failed += bad.length;
  passed += results.length - bad.length;
}

await browser.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
