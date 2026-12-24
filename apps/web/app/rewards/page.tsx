import type { Metadata } from "next";
import Link from "next/link";
import { Cake, Gift, ShoppingBag, Star, Users } from "lucide-react";
import PageBanner from "@/components/page-banner";
import MyRewards from "@/components/rewards/my-rewards";
import RewardsHeroActions from "@/components/rewards/rewards-hero-actions";

export const metadata: Metadata = {
  alternates: { canonical: "/rewards" },
  title: "PaninoPoints Rewards",
  description: "Join PaninoPoints, free: earn 10 points for every $1 at Al Panino's and redeem them for free drinks, desserts, specialty fries and sandwiches from The Mob.",
};

const STEPS = [
  { Icon: ShoppingBag, title: "Order", text: "Order on the website or in the app while signed in." },
  { Icon: Star, title: "Earn", text: "10 points for every $1, plus bonus points from challenges, added once your order is picked up or delivered." },
  { Icon: Gift, title: "Redeem", text: "Swap points for free food and add it to your next order." },
];

const FAQ = [
  { q: "How many points do I earn?", a: "10 PaninoPoints for every $1 of your order before tax, on pickup, delivery and catering orders." },
  { q: "When do my points arrive?", a: "As soon as the store marks your order picked up or delivered." },
  {
    q: "What are challenges?",
    a: "Small goals for bonus points, like ordering on a Tuesday and a Wednesday in the same week. Your progress shows on this page, and the bonus is added on its own when the order that finishes one is picked up. New ones start every week or month.",
  },
  { q: "Can I earn as a guest?", a: "Verify your email at checkout and the points are saved to your email. Add a password afterwards to keep them and sign in anywhere." },
  { q: "How do I use a reward?", a: "Redeem it here or in the app, pick your free item, and it goes into your order at $0, options included." },
];

export default function RewardsPage() {
  return (
    <>
      <PageBanner crumb="Rewards" eyebrow="PaninoPoints" title="Eat. Earn. Repeat." intro="Free to join. Every order gets you closer to free food, plus a birthday treat and $5 for every friend you bring.">
        <RewardsHeroActions />
      </PageBanner>
      <div className="bg-cream">
        <div className="mx-auto max-w-7xl space-y-16 px-4 py-12 sm:px-6">
          {/* First, what they came for: a member's points and rewards (what
              points get you, for everyone else). */}
          <section aria-labelledby="redeem" id="my-rewards" className="scroll-mt-28">
            <h2 id="redeem" className="font-display text-3xl font-extrabold tracking-tight text-ink">
              Rewards
            </h2>
            <div className="mt-6">
              <MyRewards />
            </div>
          </section>

          <section aria-labelledby="how">
            <h2 id="how" className="font-display text-3xl font-extrabold tracking-tight text-ink">How it works</h2>
            <ol className="mt-6 grid gap-4 md:grid-cols-3">
              {STEPS.map(({ Icon, title, text }, i) => (
                // Phones: the number beside the words, so the three steps stay short.
                <li key={title} className="flex gap-4 rounded-2xl bg-white p-5 ring-1 ring-stone-200 md:block md:p-6">
                  <span className="flex shrink-0 items-center gap-3 self-start">
                    <span className="font-display text-4xl font-extrabold leading-none text-brand">{i + 1}</span>
                    <Icon className="size-6 text-ink" aria-hidden />
                  </span>
                  <div>
                    <h3 className="text-xl font-bold text-ink md:mt-3">{title}</h3>
                    <p className="mt-1 text-[15px] leading-6 text-stone-600">{text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <section aria-labelledby="extras">
            <h2 id="extras" className="font-display text-3xl font-extrabold tracking-tight text-ink">
              More perks
            </h2>
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              <div className="flex items-start gap-4 rounded-2xl bg-brand p-6 text-white">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-white/10">
                  <Users className="size-6 text-gold" aria-hidden />
                </span>
                <div>
                  <h3 className="text-xl font-bold">Give $5, get $5</h3>
                  <p className="mt-1 text-[15px] leading-6 text-white/85">Friends save $5 on their first order of $15+. You get $5 when they order.</p>
                  <Link href="/account" className="mt-3 inline-block text-[13px] font-extrabold uppercase tracking-wide text-gold hover:underline">
                    Get your code
                  </Link>
                </div>
              </div>
              <div className="flex items-start gap-4 rounded-2xl bg-ink p-6 text-white">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-white/10">
                  <Cake className="size-6 text-gold" aria-hidden />
                </span>
                <div>
                  <h3 className="text-xl font-bold">Birthday treat</h3>
                  <p className="mt-1 text-[15px] leading-6 text-stone-300">Add your birthday in the Al Panino&apos;s app and a free Mob sandwich arrives on your day.</p>
                </div>
              </div>
            </div>
          </section>

          <section aria-labelledby="faq" className="grid gap-x-10 gap-y-6 lg:grid-cols-[1fr_2fr]">
            <h2 id="faq" className="font-display text-3xl font-extrabold tracking-tight text-ink">Questions</h2>
            <div className="divide-y divide-stone-200 rounded-2xl bg-white ring-1 ring-stone-200">
              {FAQ.map(({ q, a }) => (
                <details key={q} className="group p-5">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-bold text-ink [&::-webkit-details-marker]:hidden">
                    {q}
                    <span className="text-xl text-brand transition-transform group-open:rotate-45" aria-hidden>
                      +
                    </span>
                  </summary>
                  <p className="mt-2 text-[15px] leading-6 text-stone-600">{a}</p>
                </details>
              ))}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
