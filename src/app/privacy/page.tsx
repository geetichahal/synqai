import type { Metadata } from "next";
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
  ["Account", "If you sign up: your first name (optional), and your encryption key locked twice, once by your password and once by your recovery code. Never the password or the code themselves."],
];

export default function PrivacyPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-12">
        <p className="text-sm font-semibold text-accent">Privacy</p>
        <h1 className="mt-1 font-display text-4xl font-bold tracking-tight">Your keys and chats stay with you</h1>
        <p className="mt-4 text-lg text-muted">
          SynqAI has no server accounts and no database. Everything personal is saved in your own browser, locked with your password if you
          set one, and the AI providers you choose answer your messages. Nobody else who visits the site can see your chats.
        </p>

        <H2>What is saved, and where</H2>
        <p className="text-muted">All of this lives in your browser&apos;s local storage, on your device:</p>
        <dl className="mt-4 divide-y divide-grid rounded-theme border-theme bg-surface shadow-theme">
          {STORED.map(([k, v]) => (
            <div key={k} className="grid gap-1 px-5 py-3 sm:grid-cols-[10rem_1fr]">
              <dt className="font-semibold">{k}</dt>
              <dd className="text-sm text-muted">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-sm text-muted">
          It doesn&apos;t sync between devices. Delete it any time in{" "}
          <Link href="/settings#data" className="underline underline-offset-4 hover:text-text">
            Settings → Data
          </Link>
          , or by clearing this site&apos;s data in your browser. Without a password, anyone who uses this browser profile can open the app and
          see it. With one, it&apos;s encrypted (everything above except your theme and first name).
        </p>

        <H2 id="account">Your account and password</H2>
        <ul className="list-disc space-y-2 pl-5 text-muted">
          <li>
            Signing up creates a password lock <strong className="text-text">on this device only</strong>. There&apos;s no email and nothing is sent
            to a server, so the account doesn&apos;t sync: on another device, you sign up there.
          </li>
          <li>
            Your keys, chats, memory, usage and settings are encrypted with a random key (AES-256-GCM) before they&apos;re saved. That key is only
            ever saved locked: once with your password (stretched with PBKDF2, 600,000 rounds of SHA-256) and once with your recovery code. The
            password and the code are never stored or sent anywhere.
          </li>
          <li>
            SynqAI locks itself after 30 minutes without use, or when you press the lock button. If you tick &ldquo;keep me logged in&rdquo;, the
            key is kept in this browser (it can&apos;t be copied out) for up to 7 days, so don&apos;t tick it on a shared computer.
          </li>
          <li>
            There&apos;s no reset email, because nobody else has your password, including us. Instead, signing up gives you a{" "}
            <strong className="text-text">recovery code</strong> to save: if you forget your password, it sets a new one and keeps your data. Lose
            both, and the only way back in is to erase SynqAI&apos;s data on this device and start again. Keep the code private: with it and this
            device, anyone can open your data.
          </li>
          <li>
            The lock protects your data on this device. Once you send a message, it goes to the AI provider as described below, the same as
            without a password.
          </li>
        </ul>

        <H2>How a message travels</H2>
        <ol className="list-decimal space-y-2 pl-5 text-muted">
          <li>The router runs in your browser and picks a model with free quota left.</li>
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
        <p className="text-muted">SynqAI has no ads, no analytics and no tracking cookies.</p>

        <div className="mt-12">
          <Link
            href="/setup"
            className="inline-block rounded-full border-theme bg-accent px-6 py-3 font-semibold text-on-accent shadow-glow transition hover:scale-[1.03]"
          >
            Add your first key →
          </Link>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

function H2({ children, id }: { children: React.ReactNode; id?: string }) {
  return (
    <h2 id={id} className="mb-3 mt-10 scroll-mt-24 font-display text-2xl font-bold">
      {children}
    </h2>
  );
}
