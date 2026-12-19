import {
  ArrowRight,
  BookOpen,
  Clock,
  Code,
  Coins,
  Download,
  KeyRound,
  Lightbulb,
  Lock,
  MessageSquare,
  PenLine,
  Plus,
  Search,
  Server,
  ShieldCheck,
  Shuffle,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { InstallButton } from "@/components/InstallButton";
import { HeroDemo } from "@/components/landing/HeroDemo";
import { QuotaCalculator } from "@/components/landing/QuotaCalculator";
import { SyncNodes } from "@/components/SyncNodes";
import { buttonLarge, buttonPrimary, buttonSecondary } from "@/components/ui";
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
    a: "Only you can. They're saved to your SynqAI account, encrypted at rest, and every request for them is checked against your login, so no other account can read them. They follow you to any device you log in on, and you can download or delete them at any time in Settings. Forgot your password? Reset it from the link we email you.",
  },
  {
    q: "Should I paste private things into it?",
    a: "Treat it like any free AI service. Some providers may use free-tier prompts to improve their models, so check their terms and keep personal or secret information out of your chats.",
  },
  {
    q: "Can I install it like an app?",
    a: "Yes. In Chrome or Edge on a laptop or Android, use the “Install app” button (or the install icon in the address bar). On an iPhone or iPad, open SynqAI in Safari, tap Share, then “Add to Home Screen”. The installed app opens like any other app; it needs an internet connection to load your account and get answers.",
  },
  {
    q: "What if a free tier changes?",
    a: "Free tiers change often. SynqAI learns from the provider's own replies (a “slow down” answer always wins over its estimates), and you can edit every limit in Settings.",
  },
];

/** Who SynqAI is for: anyone who uses AI, for anything. */
const USES: { icon: LucideIcon; label: string }[] = [
  { icon: PenLine, label: "Writing" },
  { icon: Code, label: "Coding" },
  { icon: Search, label: "Research" },
  { icon: BookOpen, label: "Studying" },
  { icon: Lightbulb, label: "Everyday questions" },
];

export default function Home() {
  const free = CATALOG.filter((p) => p.lane === "free");
  const paid = CATALOG.filter((p) => p.lane === "paid");

  return (
    <>
      <SiteHeader />
      <main className="flex-1">
        {/* Hero */}
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pb-20 pt-12 md:grid-cols-[1.05fr_1fr] md:pt-20">
          <div className="animate-rise">
            <p className="inline-flex items-center gap-2 rounded-full border-theme bg-surface px-3 py-1 text-xs font-medium text-muted shadow-theme-sm">
              <span className="size-1.5 rounded-full bg-ok" aria-hidden="true" />
              {free.length} free providers · {free.reduce((n, p) => n + p.models.length, 0)} free models
            </p>
            <h1 className="mt-6 text-5xl font-semibold leading-[1.02] tracking-tight sm:text-[64px]">
              Every free AI.{" "}
              <span className="whitespace-nowrap text-accent">One chat.</span>
            </h1>
            <p className="mt-5 max-w-lg text-lg leading-relaxed text-muted">
              Add your free keys for Gemini, Groq, NVIDIA and more. When one model&apos;s free quota runs out, SynqAI hands your conversation
              to the next one, so you keep going without paying.
            </p>
            <ul className="mt-6 flex flex-wrap gap-2" aria-label="Made for">
              {USES.map((u) => {
                const Icon = u.icon;
                return (
                  <li key={u.label} className="inline-flex items-center gap-1.5 rounded-full border-theme bg-surface px-3 py-1 text-xs font-medium shadow-theme-sm">
                    <Icon className="size-3.5 text-accent" aria-hidden="true" />
                    {u.label}
                  </li>
                );
              })}
            </ul>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/setup" className={`${buttonPrimary} ${buttonLarge}`}>
                Get started free
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
              <a href="#how" className={`${buttonSecondary} ${buttonLarge}`}>
                How it works
              </a>
              <InstallButton className="inline-flex h-12 items-center gap-2 rounded-lg px-4 text-[15px] font-medium text-muted transition hover:bg-surface-2 hover:text-text" />
            </div>
            <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted">
              <li className="inline-flex items-center gap-1.5">
                <Lock className="size-3.5" aria-hidden="true" /> Private and encrypted
              </li>
              <li className="inline-flex items-center gap-1.5">
                <Coins className="size-3.5" aria-hidden="true" /> Free tiers only; paid is optional
              </li>
              <li className="inline-flex items-center gap-1.5">
                <Download className="size-3.5" aria-hidden="true" /> Installs like an app
              </li>
            </ul>
          </div>
          <HeroDemo />
        </section>

        {/* Calculator */}
        <Section id="quota" eyebrow="Free, added up" title="How much free AI do you get?">
          <p className="-mt-2 mb-7 max-w-2xl text-muted">One free tier runs out fast. Several together last a whole day of heavy use. Pick the keys you&apos;d add:</p>
          <QuotaCalculator />
        </Section>

        {/* How it works */}
        <Section id="how" eyebrow="How it works" title="A router that knows every quota">
          <div className="flex flex-col items-stretch md:flex-row md:items-center">
            <Node icon={MessageSquare} title="Your message" text="You ask, in one chat, like any AI app." />
            <Connector />
            <Node
              icon={Shuffle}
              title="The router"
              text="Counts requests and tokens per minute and per day for every model, and listens when a provider says “slow down”."
              highlight
            />
            <Connector />
            <div className="flex-1 rounded-theme-lg border-theme bg-surface p-5 shadow-theme-sm">
              <p className="flex items-center gap-2 font-semibold">
                <SyncNodes state="switching" className="size-5" />
                Free models, in your order
              </p>
              <ul className="mt-3 space-y-2 text-sm">
                <ModelRow name="Gemini 3.5 Flash-Lite" state="Used up" tone="warn" />
                <ModelRow name="Llama 3.3 70B" state="Answers" tone="ok" />
                <ModelRow name="Nemotron 3 Ultra" state="Next up" tone="muted" />
              </ul>
            </div>
            <Connector dashed />
            <Node icon={Coins} title="Paid lane (optional)" text="Off unless you turn it on. Asks first, and never goes over your monthly cap." muted />
          </div>
          <ol className="mt-10 grid gap-4 sm:grid-cols-3">
            <Step n={1} icon={KeyRound} title="Add free keys" text="One to three minutes each. The setup page shows exactly where to click." />
            <Step n={2} icon={MessageSquare} title="Just chat" text="SynqAI picks the best model that has quota left, or the one you choose." />
            <Step n={3} icon={Shuffle} title="Never hit a wall" text="When a model runs out, the next one takes over with your whole conversation." />
          </ol>
        </Section>

        {/* Providers */}
        <Section id="providers" eyebrow="Models" title="Free first. Paid only if you say so.">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[...free, ...paid].map((p) => (
              <div key={p.id} className="flex flex-col rounded-theme-lg border-theme bg-surface p-5 shadow-theme-sm transition hover:border-line-strong">
                <div className="flex items-center justify-between gap-2">
                  <p className="flex min-w-0 items-center gap-2 font-semibold">
                    <span className="size-2.5 shrink-0 rounded-full" style={{ background: `var(--series-${p.id})` }} aria-hidden="true" />
                    <span className="truncate">{p.name}</span>
                  </p>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${p.lane === "free" ? "bg-ok/10 text-ok" : "border-theme text-muted"}`}>
                    {p.lane === "free" ? "Free" : "Paid"}
                  </span>
                </div>
                <ul className="mt-3 flex-1 space-y-1 text-sm text-muted">
                  {p.models.map((m) => (
                    <li key={m.id} className="truncate">
                      {m.label.replace(/ \(.*\)$/, "")}
                    </li>
                  ))}
                </ul>
                <p className="mt-4 inline-flex items-center gap-1.5 border-t-[length:var(--border-width)] border-line pt-3 text-xs text-muted">
                  <Clock className="size-3.5" aria-hidden="true" />
                  Key in {guideFor(p.id)?.time.toLowerCase() ?? "a few minutes"}
                </p>
              </div>
            ))}
          </div>
          <p className="mt-5 text-sm text-muted">
            Want GPT or Claude for free? GPT-OSS runs free on Groq and Cerebras. Claude and GPT-4.1 are paid, using your own API credits.
          </p>
        </Section>

        {/* Privacy */}
        <Section id="privacy" eyebrow="Privacy" title="Your workspace is yours alone">
          <div className="grid gap-3 md:grid-cols-3">
            <Fact
              icon={Lock}
              title="Private to your account"
              text="Keys, chats, quota and spending are saved to your account, encrypted at rest, and only ever returned to you after you log in."
            />
            <Fact
              icon={Server}
              title="A relay that keeps nothing"
              text="Some providers block calls from browsers, so requests pass through a small relay that forwards them and doesn't store or log your messages or keys."
            />
            <Fact icon={ShieldCheck} title="Only real AI APIs" text="The relay talks only to the eight providers' chat and model-list addresses, so it can't be used for anything else." />
          </div>
          <Link href="/privacy" className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:underline hover:underline-offset-4">
            Read the full privacy page
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </Section>

        {/* FAQ */}
        <Section id="faq" eyebrow="FAQ" title="Common questions">
          <div className="divide-y divide-line overflow-hidden rounded-theme-lg border-theme bg-surface shadow-theme-sm">
            {FAQ.map((f) => (
              <details key={f.q} className="group px-5 py-4 open:bg-surface-2/50">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                  {f.q}
                  <Plus className="size-4 shrink-0 text-muted transition-transform duration-300 ease-theme group-open:rotate-45" aria-hidden="true" />
                </summary>
                <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted">{f.a}</p>
              </details>
            ))}
          </div>
        </Section>

        {/* CTA */}
        <section className="mx-auto max-w-6xl px-4 pb-24 pt-4">
          <div className="flex flex-col items-center rounded-theme-lg border-theme bg-surface px-6 py-12 text-center shadow-theme sm:py-16">
            <span className="grid size-14 place-items-center rounded-2xl border-theme bg-bg">
              <SyncNodes state="idle" className="size-9" />
            </span>
            <h2 className="mt-6 text-3xl font-semibold tracking-tight sm:text-4xl">Start with one free key.</h2>
            <p className="mx-auto mt-3 max-w-md text-muted">Gemini takes about a minute. Add more whenever you like; each one adds to your daily quota.</p>
            <Link href="/setup" className={`${buttonPrimary} ${buttonLarge} mt-8`}>
              Add your first key
              <ArrowRight className="size-4" aria-hidden="true" />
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
    <section id={id} className="mx-auto max-w-6xl scroll-mt-28 px-4 py-16 sm:py-20 md:scroll-mt-20">
      <p className="text-sm font-semibold text-accent">{eyebrow}</p>
      <h2 className="mb-8 mt-2 text-3xl font-semibold tracking-tight sm:text-[40px] sm:leading-tight">{title}</h2>
      {children}
    </section>
  );
}

function Node({ icon: Icon, title, text, highlight, muted }: { icon: LucideIcon; title: string; text: string; highlight?: boolean; muted?: boolean }) {
  return (
    <div className={`flex-1 rounded-theme-lg border-theme p-5 shadow-theme-sm ${highlight ? "border-accent/30 bg-accent-soft" : "bg-surface"} ${muted ? "opacity-80" : ""}`}>
      <p className="flex items-center gap-2 font-semibold">
        <Icon className="size-4 text-accent" aria-hidden="true" />
        {title}
      </p>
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

function ModelRow({ name, state, tone }: { name: string; state: string; tone: "ok" | "warn" | "muted" }) {
  const color = { ok: "text-ok bg-ok/10", warn: "text-warn bg-warn/10", muted: "text-muted border-theme" }[tone];
  return (
    <li className="flex items-center justify-between gap-3">
      <span>{name}</span>
      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${color}`}>{state}</span>
    </li>
  );
}

function Step({ n, icon: Icon, title, text }: { n: number; icon: LucideIcon; title: string; text: string }) {
  return (
    <li className="rounded-theme-lg border-theme bg-surface p-6 shadow-theme-sm">
      <div className="flex items-center justify-between">
        <span className="grid size-9 place-items-center rounded-lg bg-accent-soft text-accent" aria-hidden="true">
          <Icon className="size-[18px]" />
        </span>
        <span className="font-display text-sm font-semibold text-muted">0{n}</span>
      </div>
      <p className="mt-4 font-semibold">{title}</p>
      <p className="mt-1 text-sm leading-relaxed text-muted">{text}</p>
    </li>
  );
}

function Fact({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  return (
    <div className="rounded-theme-lg border-theme bg-surface p-6 shadow-theme-sm">
      <span className="grid size-9 place-items-center rounded-lg bg-accent-soft text-accent" aria-hidden="true">
        <Icon className="size-[18px]" />
      </span>
      <p className="mt-4 font-semibold">{title}</p>
      <p className="mt-1.5 text-sm leading-relaxed text-muted">{text}</p>
    </div>
  );
}
