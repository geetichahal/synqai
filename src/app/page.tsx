import Link from "next/link";
import { InstallButton } from "@/components/InstallButton";
import { HeroDemo } from "@/components/landing/HeroDemo";
import { QuotaCalculator } from "@/components/landing/QuotaCalculator";
import { SiteFooter, SiteHeader } from "@/components/landing/SiteChrome";
import { CATALOG } from "@/lib/providers/catalog";
import { guideFor } from "@/lib/providers/guide";

const FAQ: { q: string; a: React.ReactNode }[] = [
  {
    q: "Is it really free?",
    a: "Yes. SynqAI itself costs nothing, and it uses the free tiers that AI providers give anyone with an account. You only pay if you add a paid key (Claude or OpenAI) and turn the paid lane on, and even then it asks first and stops at your monthly cap.",
  },
  {
    q: "Why do I need my own keys?",
    a: "Free tiers belong to a person's account. With your own keys, you get the full free allowance of each provider, and no one else can use it up. Getting a key takes one to three minutes per provider, and the setup page walks you through each one.",
  },
  {
    q: "What happens to my conversation when it switches?",
    a: "It carries on. The next model gets the whole conversation (trimmed only if it's longer than that model can read), so it picks up where the last one stopped. If a model fails halfway through an answer, the half answer is cleared and the next model answers from the start.",
  },
  {
    q: "Is this allowed?",
    a: "SynqAI uses each provider's official API with your own key, within the free limits they publish. It never logs in to ChatGPT or Claude websites or scrapes them.",
  },
  {
    q: "Can I see my chats or keys anywhere else?",
    a: "No, and nobody else who visits SynqAI can see them. They are saved only in the browser you use, and SynqAI has no server accounts or database. Sign up to lock them with a password: they're then encrypted on your device. That also means they don't sync between devices, and a forgotten password is replaced with the recovery code you get when you sign up.",
  },
  {
    q: "Should I paste private things into it?",
    a: "Treat it like any free AI service. Some providers may use free-tier prompts to improve their models, so check their terms and keep personal or secret information out of your chats.",
  },
  {
    q: "Can I install it like an app?",
    a: "Yes. In Chrome or Edge on a laptop or Android, use the “Install app” button (or the install icon in the address bar). On an iPhone or iPad, open SynqAI in Safari, tap Share, then “Add to Home Screen”. The installed app opens without internet too, with your saved chats; new answers need a connection.",
  },
  {
    q: "What if a free tier changes?",
    a: "Free tiers change often. SynqAI learns from the provider's own replies (a “slow down” answer always wins over its estimates), and you can edit every limit in Settings.",
  },
];

export default function Home() {
  const free = CATALOG.filter((p) => p.lane === "free");
  const paid = CATALOG.filter((p) => p.lane === "paid");

  return (
    <>
      <SiteHeader />
      <main className="flex-1">
        {/* Hero */}
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-12 md:grid-cols-[1.05fr_1fr] md:pt-20">
          <div className="animate-rise">
            <p className="inline-flex items-center gap-2 rounded-full border-theme bg-surface px-3 py-1 text-xs font-medium text-muted">
              <span className="size-1.5 rounded-full bg-ok" aria-hidden="true" />
              {free.length} free providers · {free.reduce((n, p) => n + p.models.length, 0)} free models
            </p>
            <h1 className="mt-5 font-display text-5xl font-bold leading-[1.05] tracking-tight sm:text-6xl">
              Every free AI.{" "}
              <span className="whitespace-nowrap bg-gradient-to-r from-accent to-accent-2 bg-clip-text text-transparent">One chat.</span>
            </h1>
            <p className="mt-5 max-w-lg text-lg text-muted">
              Add your free keys for Gemini, Groq, NVIDIA and more. When one model&apos;s free quota runs out, SynqAI hands your conversation
              to the next one, so you keep studying without paying.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/setup"
                className="rounded-full border-theme bg-accent px-6 py-3 font-semibold text-on-accent shadow-glow transition hover:scale-[1.03]"
              >
                Get started free →
              </Link>
              <a href="#how" className="rounded-full border-theme bg-surface px-6 py-3 font-semibold shadow-theme transition hover:shadow-glow">
                How it works
              </a>
              <InstallButton className="rounded-full px-4 py-3 font-semibold text-muted transition hover:text-text" />
            </div>
            <p className="mt-4 text-xs text-muted">Optional sign-up, no email. Your keys and chats stay in your browser, locked with your password.</p>
          </div>
          <HeroDemo />
        </section>

        {/* Calculator */}
        <Section id="quota" eyebrow="Free, added up" title="How much free AI do you get?">
          <p className="mb-6 max-w-2xl text-muted">
            One free tier runs out fast. Several together last a whole day of studying. Pick the keys you&apos;d add:
          </p>
          <QuotaCalculator />
        </Section>

        {/* How it works */}
        <Section id="how" eyebrow="How it works" title="A router that knows every quota">
          <div className="flex flex-col items-stretch md:flex-row md:items-center">
            <Node title="Your message" text="You ask, in one chat, like any AI app." />
            <Connector />
            <Node
              title="The router, in your browser"
              text="Counts requests and tokens per minute and per day for every model, and listens when a provider says “slow down”."
              highlight
            />
            <Connector />
            <div className="flex-1 rounded-theme border-theme bg-surface p-4 shadow-theme">
              <p className="font-semibold">Free models, in your order</p>
              <ul className="mt-3 space-y-1.5 text-sm">
                <ModelRow name="Gemini 3.5 Flash-Lite" state="Used up" tone="text-warn" />
                <ModelRow name="Llama 3.3 70B" state="Answers" tone="text-ok" />
                <ModelRow name="Nemotron 3 Ultra" state="Next up" tone="text-muted" />
              </ul>
            </div>
            <Connector dashed />
            <Node title="Paid lane (optional)" text="Off unless you turn it on. Asks first, and never goes over your monthly cap." muted />
          </div>
          <ol className="mt-10 grid gap-4 sm:grid-cols-3">
            <Step n={1} title="Add free keys" text="One to three minutes each. The setup page shows exactly where to click." />
            <Step n={2} title="Just chat" text="SynqAI picks the best model that has quota left, or the one you lock." />
            <Step n={3} title="Never hit a wall" text="When a model runs out, the next one takes over with your whole conversation." />
          </ol>
        </Section>

        {/* Providers */}
        <Section id="providers" eyebrow="Models" title="Free first. Paid only if you say so.">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[...free, ...paid].map((p) => (
              <div key={p.id} className="flex flex-col rounded-theme border-theme bg-surface p-4 shadow-theme">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold">{p.name}</p>
                  <span
                    className={`rounded-full border-theme px-2 py-0.5 text-[11px] font-semibold ${p.lane === "free" ? "bg-surface-2 text-ok" : "bg-surface-2 text-muted"}`}
                  >
                    {p.lane === "free" ? "Free" : "Paid"}
                  </span>
                </div>
                <ul className="mt-2 flex-1 space-y-0.5 text-sm text-muted">
                  {p.models.map((m) => (
                    <li key={m.id}>{m.label.replace(/ \(.*\)$/, "")}</li>
                  ))}
                </ul>
                <p className="mt-3 text-xs text-muted">Key: {guideFor(p.id)?.time.toLowerCase() ?? "a few minutes"}</p>
              </div>
            ))}
          </div>
          <p className="mt-4 text-sm text-muted">
            Want GPT or Claude for free? GPT-OSS runs free on Groq and Cerebras. Claude and GPT-4.1 are paid, using your own API credits.
          </p>
        </Section>

        {/* Privacy */}
        <Section id="privacy" eyebrow="Privacy" title="Your keys never leave your device">
          <div className="grid gap-3 md:grid-cols-3">
            <Fact title="Saved in your browser" text="Keys, chats, quota and spending are stored on your device, and encrypted with your password once you sign up. No server accounts, no database." />
            <Fact
              title="A relay that keeps nothing"
              text="Some providers block calls from browsers, so requests pass through a small relay that forwards them and stores or logs nothing."
            />
            <Fact title="Only real AI APIs" text="The relay talks only to the eight providers' chat and model-list addresses, so it can't be used for anything else." />
          </div>
          <Link href="/privacy" className="mt-5 inline-block text-sm font-medium text-accent underline underline-offset-4">
            Read the full privacy page →
          </Link>
        </Section>

        {/* FAQ */}
        <Section id="faq" eyebrow="FAQ" title="Questions students ask">
          <div className="space-y-2">
            {FAQ.map((f) => (
              <details key={f.q} className="group rounded-theme border-theme bg-surface px-5 py-4 shadow-theme">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold">
                  {f.q}
                  <span className="text-muted transition-transform duration-300 ease-theme group-open:rotate-45" aria-hidden="true">
                    +
                  </span>
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-muted">{f.a}</p>
              </details>
            ))}
          </div>
        </Section>

        {/* CTA */}
        <section className="mx-auto max-w-6xl px-4 pb-20">
          <div className="rounded-theme border-theme bg-surface p-8 text-center shadow-theme sm:p-12">
            <h2 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">Start with one free key.</h2>
            <p className="mx-auto mt-3 max-w-md text-muted">Gemini takes about a minute. Add more whenever you like; each one adds to your daily quota.</p>
            <Link
              href="/setup"
              className="mt-7 inline-block rounded-full border-theme bg-accent px-7 py-3 font-semibold text-on-accent shadow-glow transition hover:scale-[1.03]"
            >
              Add your first key →
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}

function Section({ id, eyebrow, title, children }: { id: string; eyebrow: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="mx-auto max-w-6xl scroll-mt-20 px-4 py-14">
      <p className="text-sm font-semibold text-accent">{eyebrow}</p>
      <h2 className="mt-1 mb-6 font-display text-3xl font-bold tracking-tight sm:text-4xl">{title}</h2>
      {children}
    </section>
  );
}

function Node({ title, text, highlight, muted }: { title: string; text: string; highlight?: boolean; muted?: boolean }) {
  return (
    <div
      className={`flex-1 rounded-theme border-theme p-4 shadow-theme ${highlight ? "bg-surface-2 shadow-glow" : "bg-surface"} ${muted ? "opacity-80" : ""}`}
    >
      <p className="font-semibold">{title}</p>
      <p className="mt-1.5 text-sm text-muted">{text}</p>
    </div>
  );
}

function Connector({ dashed }: { dashed?: boolean }) {
  return (
    <div className={`flex shrink-0 items-center justify-center ${dashed ? "opacity-50" : ""}`} aria-hidden="true">
      <span className="flow-y my-1 h-8 w-0.5 rounded-full md:hidden" />
      <span className="flow-x mx-1 hidden h-0.5 w-8 rounded-full md:block" />
    </div>
  );
}

function ModelRow({ name, state, tone }: { name: string; state: string; tone: string }) {
  return (
    <li className="flex items-center justify-between gap-3">
      <span>{name}</span>
      <span className={`text-xs font-semibold ${tone}`}>{state}</span>
    </li>
  );
}

function Step({ n, title, text }: { n: number; title: string; text: string }) {
  return (
    <li className="rounded-theme border-theme bg-surface p-5 shadow-theme">
      <span className="flex size-8 items-center justify-center rounded-full bg-accent font-display font-bold text-on-accent">{n}</span>
      <p className="mt-3 font-semibold">{title}</p>
      <p className="mt-1 text-sm text-muted">{text}</p>
    </li>
  );
}

function Fact({ title, text }: { title: string; text: string }) {
  return (
    <div className="rounded-theme border-theme bg-surface p-5 shadow-theme">
      <p className="font-semibold">{title}</p>
      <p className="mt-1.5 text-sm text-muted">{text}</p>
    </div>
  );
}
