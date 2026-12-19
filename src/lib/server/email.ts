/**
 * Sends the account emails (verify address, reset password).
 *
 * Any SMTP service works: Gmail with an app password, Brevo, Resend, Mailgun…
 * Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and MAIL_FROM.
 *
 * Without SMTP (local development and the browser tests), emails are written to
 * .data/outbox.jsonl instead. That only happens outside production, or when
 * MAIL_OUTBOX=1 is set on purpose for a local test server.
 */
import "server-only";
import { appendFile, mkdir } from "node:fs/promises";
import nodemailer, { type Transporter } from "nodemailer";

export const OUTBOX_FILE = ".data/outbox.jsonl";

export interface Email {
  to: string;
  subject: string;
  text: string;
  html: string;
}

let transport: Transporter | null = null;

function smtp(): Transporter | null {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) return null;
  const port = Number(SMTP_PORT || 465);
  transport ??= nodemailer.createTransport({
    host: SMTP_HOST,
    port,
    secure: port === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  });
  return transport;
}

export function outboxAllowed(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.MAIL_OUTBOX === "1";
}

export async function sendEmail(email: Email): Promise<void> {
  const t = smtp();
  if (t) {
    await t.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, ...email });
    return;
  }
  if (!outboxAllowed()) {
    // Never pretend an email went out.
    throw new Error("Email is not configured: set SMTP_HOST, SMTP_USER, SMTP_PASS and MAIL_FROM.");
  }
  await mkdir(".data", { recursive: true });
  await appendFile(OUTBOX_FILE, JSON.stringify({ ...email, at: Date.now() }) + "\n");
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** A plain, readable email with one button. */
export function actionEmail(o: { to: string; subject: string; intro: string; button: string; url: string; outro: string }): Email {
  const text = `${o.intro}\n\n${o.button}: ${o.url}\n\n${o.outro}\n\n— SynqAI`;
  const html = `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:480px;margin:0 auto;padding:32px 24px;color:#18181b">
<p style="font-weight:600;font-size:18px;margin:0 0 24px">SynqAI</p>
<p style="font-size:15px;line-height:1.6;margin:0 0 24px">${esc(o.intro)}</p>
<p style="margin:0 0 24px"><a href="${esc(o.url)}" style="display:inline-block;background:#18181b;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-size:14px;font-weight:500">${esc(o.button)}</a></p>
<p style="font-size:13px;line-height:1.6;color:#71717a;margin:0">${esc(o.outro)}</p>
<p style="font-size:12px;color:#a1a1aa;margin:24px 0 0;word-break:break-all">${esc(o.url)}</p></div>`;
  return { to: o.to, subject: o.subject, text, html };
}
