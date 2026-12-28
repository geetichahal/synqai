import type { Metadata } from "next";
import { ScrollText } from "lucide-react";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/landing/SiteChrome";

export const metadata: Metadata = { title: "Terms of use · SynqAI" };

const UPDATED = "28 December 2026";
const ISSUES = "https://github.com/geetichahal/synqai/issues";

export default function TermsPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-14">
        <p className="inline-flex items-center gap-1.5 text-sm font-medium text-accent">
          <ScrollText className="size-4" aria-hidden="true" />
          Terms of use
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">The short version</h1>
        <p className="mt-4 text-lg leading-relaxed text-muted">
          SynqAI is free. You bring your own AI keys and follow each provider&apos;s rules. AI answers can be wrong. The service is offered as it
          is, and it may change. You can delete your account whenever you like.
        </p>
        <p className="mt-3 text-sm text-muted">Last updated {UPDATED}. By creating an account or using SynqAI, you agree to these terms.</p>

        <H2>1. What SynqAI is</H2>
        <P>
          SynqAI is a free chat app. It sends your messages to AI providers (Google Gemini, Groq, Cerebras, NVIDIA, Mistral, OpenRouter, and
          optionally OpenAI and Anthropic) using API keys that you add, and moves to another provider when one runs out of free quota. SynqAI
          doesn&apos;t provide AI models itself and doesn&apos;t sell access to them.
        </P>

        <H2>2. Your account</H2>
        <Ul>
          <li>Give a real email address and keep your password to yourself. One account per person.</li>
          <li>You must be old enough to agree to these terms where you live, and to the terms of every AI provider whose key you add.</li>
          <li>You&apos;re responsible for what happens in your account. If you think someone else has used it, change your password.</li>
        </Ul>

        <H2>3. Your keys and the AI providers</H2>
        <Ul>
          <li>
            Each key is your own account with that provider. You agree to follow that provider&apos;s terms and usage policies, including what
            you may ask its models to do.
          </li>
          <li>
            Free allowances are set by the providers and change without notice. The limits SynqAI shows are estimates from the providers&apos;
            published numbers.
          </li>
          <li>
            Paid keys are optional and billed by the provider, not by SynqAI. The monthly cap and the ask-first prompt are there to help, but you
            remain responsible for charges on your keys. Set a spending limit with the provider too.
          </li>
        </Ul>

        <H2>4. Fair use</H2>
        <P>Please don&apos;t:</P>
        <Ul>
          <li>use SynqAI for anything illegal, or to harm, harass or deceive people;</li>
          <li>try to reach another person&apos;s account or data, or get around SynqAI&apos;s security;</li>
          <li>use the relay for anything other than chatting through SynqAI, or send automated bulk traffic through it;</li>
          <li>resell SynqAI or present it as your own service.</li>
        </Ul>
        <P>Accounts that break these rules may be suspended or deleted.</P>

        <H2>5. AI answers can be wrong</H2>
        <P>
          Answers come from the AI models, not from SynqAI, and they can be inaccurate, out of date or made up. Don&apos;t rely on them for
          medical, legal, financial or safety decisions; check anything important with a reliable source or a qualified person.
        </P>

        <H2>6. Your content</H2>
        <P>
          Your chats, notes and files stay yours. SynqAI only stores them to run the service for you, as described in the{" "}
          <Link href="/privacy" className="font-medium text-accent hover:underline">
            privacy page
          </Link>
          . You can download or delete them at any time in Settings.
        </P>

        <H2>7. The service is free and offered as it is</H2>
        <P>
          SynqAI is a free project run by one person. It&apos;s provided &ldquo;as is&rdquo;, without promises that it will always be
          available, error-free, or suitable for a particular purpose. Features may change, and the service may pause or end; if it&apos;s
          going to shut down, the plan is to give notice so you can download your data first.
        </P>
        <P>
          As far as the law allows, SynqAI isn&apos;t responsible for losses caused by using it, including provider charges, lost chats, or an
          AI answer you acted on. Nothing here takes away rights that the law where you live says can&apos;t be taken away.
        </P>

        <H2>8. Ending your account</H2>
        <P>
          You can delete your account at any time in Settings → Your data; this deletes your keys, chats and settings from SynqAI&apos;s
          database.
        </P>

        <H2>9. Changes to these terms</H2>
        <P>
          If these terms change, the date at the top changes too. For an important change, you&apos;ll be told in the app or by email before it
          applies. If you don&apos;t agree with a change, you can delete your account.
        </P>

        <H2>10. Questions</H2>
        <P>
          Open an issue on{" "}
          <a href={ISSUES} target="_blank" rel="noreferrer" className="font-medium text-accent hover:underline">
            SynqAI&apos;s GitHub page
          </a>
          . Please don&apos;t post keys or personal details there; it&apos;s public.
        </P>
      </main>
      <SiteFooter />
    </>
  );
}

function H2({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-3 mt-12 text-xl font-semibold tracking-tight">{children}</h2>;
}

function P({ children }: { children: React.ReactNode }) {
  return <p className="mt-3 leading-relaxed text-muted">{children}</p>;
}

function Ul({ children }: { children: React.ReactNode }) {
  return <ul className="mt-3 list-disc space-y-2 pl-5 leading-relaxed text-muted marker:text-line-strong">{children}</ul>;
}
