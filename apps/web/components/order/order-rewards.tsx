"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight, PartyPopper, Sparkles } from "lucide-react";
import { browserSupabase } from "@/lib/browser-supabase";
import { pointsJourney } from "@/lib/ordering/points";
import { storeParts } from "@/lib/ordering/timing";
import { usePointsBalance } from "@/lib/use-points";
import { ChallengeCard, useChallenges, type Challenge, type Pending } from "@/components/rewards/challenges";

type Order = {
  id: string;
  status: string;
  order_type: string;
  created_at: string;
  requested_ready_at: string | null;
  subtotal_amount: number;
  discount_amount: number | null;
};

// A date on the stores' clock, as YYYY-MM-DD.
const dayKey = (iso: string) => {
  const p = storeParts(new Date(iso));
  return `${p.year}-${String(p.month + 1).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
};
const when = (o: { requested_ready_at: string | null; created_at: string }) => o.requested_ready_at ?? o.created_at;

// The first day of a challenge's period, from its last (YYYY-MM-DD).
function periodStart(c: Challenge): string {
  const [y, m, d] = c.period_end.split("-").map(Number);
  const start = c.period === "week" ? new Date(Date.UTC(y, m - 1, d - 6)) : new Date(Date.UTC(y, m - 1, 1));
  return start.toISOString().slice(0, 10);
}

// What an order does for a member's rewards, on its page: the points it
// adds and how close that puts them to the next reward; the challenges it
// counts toward (the step it'll fill, once it's picked up); and when it's
// the order that finished a challenge, the bonus -- the moment to enjoy.
// Only what this order touches: everything else is on the Rewards page.
export default function OrderRewards({ order, userId, points }: { order: Order; userId: string; points: number }) {
  const balance = usePointsBalance();
  const challenges = useChallenges(userId);
  const picked = order.status === "completed";
  // Days this period already counted (completed orders), and the
  // challenges this order finished.
  const [counted, setCounted] = useState<{ days: Set<string>; finished: Set<string> } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const supabase = browserSupabase();
    const since = new Date(Date.now() - 40 * 86400000).toISOString();
    Promise.all([
      supabase.from("orders").select("id, created_at, requested_ready_at").eq("user_id", userId).eq("status", "completed").gte("created_at", since).limit(200),
      supabase.from("challenge_completions").select("challenge_id").eq("order_id", order.id),
    ]).then(([done, finished]) => {
      if (cancelled) return;
      setCounted({
        days: new Set((done.data ?? []).filter((o) => o.id !== order.id).map((o) => dayKey(when(o)))),
        finished: new Set((finished.data ?? []).map((f) => f.challenge_id as string)),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [userId, order.id, order.status]);

  const day = dayKey(when(order));
  const dow = storeParts(new Date(when(order))).dayIndex;
  const spent = Number(order.subtotal_amount) - Number(order.discount_amount ?? 0);

  // The challenges this order counts toward, and the step it'll fill.
  const touched: { c: Challenge; pending: Pending; finishedHere: boolean }[] = [];
  for (const c of challenges ?? []) {
    const finishedHere = !!counted?.finished.has(c.id);
    if (finishedHere) {
      touched.push({ c, pending: null, finishedHere });
      continue;
    }
    if (picked || c.completed || !counted) continue;
    if (day < periodStart(c) || day > c.period_end || spent < Number(c.min_subtotal ?? 0)) continue;
    if (c.kind === "weekdays") {
      if (c.weekdays?.includes(dow) && !c.done_days.includes(dow)) touched.push({ c, pending: { day: dow }, finishedHere });
    } else if (!counted.days.has(day)) {
      touched.push({ c, pending: {}, finishedHere });
    }
  }

  const bonus = touched.filter((t) => t.finishedHere).reduce((n, t) => n + t.c.bonus_points, 0);
  // Picked up: the balance already has this order's points (and any
  // challenge bonus it finished), so the road starts from before them.
  const before = balance === null ? null : picked ? Math.max(0, balance - points - bonus) : balance;
  const j = before === null ? null : pointsJourney(before, points + bonus);
  const unlocks = j?.unlocked[j.unlocked.length - 1];

  return (
    <section className="rounded-2xl bg-white p-6 ring-1 ring-stone-200" aria-label="Your rewards">
      <h2 className="text-[13px] font-extrabold uppercase tracking-[0.12em] text-stone-500">Your rewards</h2>

      {bonus > 0 && (
        <p className="mt-3 flex items-start gap-2.5 rounded-xl bg-gold px-4 py-3 text-[15px] font-bold text-ink">
          <PartyPopper className="mt-0.5 size-5 shrink-0" aria-hidden />
          <span>
            Challenge complete! <span className="font-extrabold">+{bonus.toLocaleString("en-CA")} bonus points</span> added.
          </span>
        </p>
      )}

      {/* The points, and where they get you. */}
      <div className="mt-3">
        <p className="flex items-start gap-2 text-[15px] leading-6 text-ink">
          <Sparkles className="mt-1 size-4 shrink-0 text-brand" aria-hidden />
          <span>
            <strong>+{points.toLocaleString("en-CA")} PaninoPoints</strong>{" "}
            {picked ? "added." : `once it's ${order.order_type === "delivery" ? "delivered" : "picked up"}.`}
            {j &&
              (unlocks ? (
                <>
                  {" "}
                  {bonus > 0 ? "With the bonus, that" : "That"} <strong className="text-brand">unlocks {unlocks.one}</strong>.
                </>
              ) : j.next ? (
                ` Then ${(j.next.cost - j.after).toLocaleString("en-CA")} more for ${j.next.one}.`
              ) : (
                " Enough for any reward."
              ))}
          </span>
        </p>
        {j?.goal && (
          <div className="mt-2.5">
            <div className="relative h-2 overflow-hidden rounded-full bg-stone-200" aria-hidden>
              <div className="absolute inset-y-0 left-0 rounded-full bg-brand transition-[width] duration-700" style={{ width: `${j.reach * 100}%` }} />
              <div className="absolute inset-y-0 left-0 rounded-full bg-gold" style={{ width: `${j.had * 100}%` }} />
            </div>
            <p className="mt-1.5 flex justify-between text-[12px] font-semibold text-stone-500">
              <span className="tabular-nums">{j.after.toLocaleString("en-CA")} points</span>
              <span>{j.goal.title} at {j.goal.cost.toLocaleString("en-CA")}</span>
            </p>
          </div>
        )}
      </div>

      {/* The challenges it counts toward. */}
      {touched.length > 0 && (
        <ul className="mt-4 space-y-3">
          {touched.map(({ c, pending }) => (
            <ChallengeCard key={c.id} c={c} pending={pending} />
          ))}
        </ul>
      )}

      <Link href="/rewards#my-rewards" className="mt-4 inline-flex items-center gap-1 text-[13px] font-extrabold uppercase tracking-wide text-brand hover:underline">
        All rewards and challenges
        <ChevronRight className="size-4" aria-hidden />
      </Link>
    </section>
  );
}
