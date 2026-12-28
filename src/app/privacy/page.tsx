import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/landing/SiteChrome";
import { CATALOG } from "@/lib/providers/catalog";

export const metadata: Metadata = { title: "Privacy · SynqAI" };

const STORED: [string, string][] = [
  ["API keys", "The keys you add, one per provider."],
  ["Chats", "Your current conversation."],
  ["Quota counts", "When each model was used and how many tokens it took, for the last 24 hours."],
  ["Files you attach", "The text of each file, saved with the chat. Files are read in your browser; the text goes to the model with your question, like the rest of the chat. The file itself is never uploaded to us."],
  ["Leaderboard", "For each answer: which model, a rough topic (code, maths, writing or everyday), timings, whether it failed, and your 👍/👎. Never the question or answer text. Clear it on the Leaderboard page."],
  ["Memory", "Notes about you and a summary of the current chat, if memory is on. You can view, edit or clear them on the Memory page."],
  ["Activity", "The last 200 answers and switches, for the quota page."],
  ["Paid spend", "How much the paid lane has spent this month."],
  ["Settings", "Model order, limits you edited, paid-lane settings and your theme."],
  ["Error reports", "When a page crashes, what went wrong: the error message, the page's path (no ?query), the code location and the browser version. Never your keys, email, chats or account. Deleted once an error hasn't happened for 30 days."],
  ["Account", "Your name, your email address, and a scrypt hash of your password (never the password itself). Sessions record the browser and IP address they were made from, and expire after 7 days."],
];

export default function PrivacyPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-14">
        <p className="inline-flex items-center gap-1.5 text-sm font-medium text-accent">
          <ShieldCheck className="size-4" aria-hidden="true" />
          Privacy
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Your workspace is yours alone</h1>
        <p className="mt-4 text-lg leading-relaxed text-muted">
          Your SynqAI account keeps your keys, chats and settings so they follow you to any device. They&apos;re encrypted before they&apos;re
          stored, only returned to you after you log in, and you can download or delete them at any time.
        </p>

        <H2>What is saved</H2>
        <p className="text-muted">Saved to your account in SynqAI&apos;s database (only your theme stays in your browser):</p>
        <dl className="mt-4 divide-y divide-grid rounded-theme-lg border-theme bg-surface">
          {STORED.map(([k, v]) => (
            <div key={k} className="grid gap-1 px-5 py-3 sm:grid-cols-[10rem_1fr]">
              <dt className="font-medium">{k}</dt>
              <dd className="text-sm text-muted">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-sm text-muted">
          Download a copy or erase it any time in{" "}
          <Link href="/settings#data" className="underline underline-offset-4 hover:text-text">
            Settings → Your data
          </Link>
          . Deleting your account removes everything above straight away.
        </p>

        <H2 id="account">How your account is protected</H2>
        <ul className="list-disc space-y-2 pl-5 text-muted">
          <li>
            Every request for your data is checked against your login session, and the database is only ever asked for{" "}
            <strong className="text-text">your own</strong> rows. No other account can read them.
          </li>
          <li>
            Your data is encrypted at rest with AES-256-GCM, using a key kept separately from the database. Each item is also tied to your
            account, so it can&apos;t be read as anyone else&apos;s, even by copying it inside the database.
          </li>
          <li>
            Passwords are stored only as salted scrypt hashes. Log-in, sign-up and reset attempts are rate-limited, and the session cookie is
            HTTP-only and secure, so page scripts can&apos;t read it.
          </li>
          <li>
            You confirm your email before your account can be used. Forgot your password? We email a reset link that works once, within an
            hour; resetting signs you out everywhere else.
          </li>
          <li>
            Encryption at rest protects against a leaked copy of the database. SynqAI&apos;s server can still read your data while handling your
            requests (to save and return it), so keep secrets out of your chats, as with any online service.
          </li>
        </ul>

        <H2>How a message travels</H2>
        <ol className="list-decimal space-y-2 pl-5 text-muted">
          <li>The router runs in the app on your device and picks a model with free quota left.</li>
          <li>
            Your browser sends the conversation and that provider&apos;s key to SynqAI&apos;s relay, because some providers don&apos;t accept calls
            straight from a web page.
          </li>
          <li>The relay passes the request on to the provider unchanged and streams the answer back to you.</li>
        </ol>

        <H2>What the relay does and doesn&apos;t do</H2>
        <ul className="list-disc space-y-2 pl-5 text-muted">
          <li>It doesn&apos;t save or log your messages, answers or keys. It keeps nothing between requests.</li>
          <li>It forwards only the headers a provider needs (like the key and content type), never your cookies.</li>
          <li>
            It only talks to these providers, and only to their chat and model-list addresses:{" "}
            {CATALOG.map((p) => p.name).join(", ")}. It can&apos;t be used to reach any other website.
          </li>
          <li>
            The hosting platform it runs on may keep standard request records (such as the time and which provider was called), as all websites
            do. Message contents are not part of those records.
          </li>
        </ul>

        <H2>The AI providers</H2>
        <p className="text-muted">
          Your messages are processed by the provider that answers them, under that provider&apos;s own terms and privacy policy. Some providers
          may use free-tier prompts to improve their models. Check the terms of the providers you add, and keep passwords, personal details and
          anything secret out of your chats.
        </p>

        <H2>Voice typing</H2>
        <p className="text-muted">
          The microphone button uses your browser&apos;s built-in speech recognition. Your browser sends the audio to its maker&apos;s speech
          service (Google for Chrome and Edge, Apple for Safari) and puts the words in the message box. SynqAI never receives the audio, and
          nothing goes to a model until you press Send. If you&apos;d rather not, just type.
        </p>

        <H2>No tracking</H2>
        <p className="text-muted">
          SynqAI has no ads, no analytics and no tracking cookies. The only cookie is your login session. Crash reports (above) record errors,
          not people: they aren&apos;t linked to your account, and keys, emails and chat text are removed before they&apos;re saved.
        </p>
        <p className="mt-3 text-muted">
          Using SynqAI also means agreeing to the{" "}
          <Link href="/terms" className="font-medium text-accent hover:underline">
            terms of use
          </Link>
          .
        </p>

        <div className="mt-12">
          <Link
            href="/signup"
            className="inline-flex h-10 items-center rounded-lg bg-accent px-5 text-sm font-medium text-on-accent transition hover:opacity-90"
          >
            Create your account
          </Link>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

function H2({ children, id }: { children: React.ReactNode; id?: string }) {
  return (
    <h2 id={id} className="mb-3 mt-12 scroll-mt-24 text-xl font-semibold tracking-tight">
      {children}
    </h2>
  );
}
