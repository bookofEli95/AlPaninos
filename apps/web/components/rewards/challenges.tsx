"use client";

import { useEffect, useState } from "react";
import { Check, Trophy } from "lucide-react";
import { browserSupabase } from "@/lib/browser-supabase";
import { storeParts } from "@/lib/ordering/timing";

// Challenges: bonus PaninoPoints for ordering on the days, or as often as,
// the store sets (the challenges migration; edited in Supabase). The
// database scores them and adds the bonus when the order that finishes
// one is picked up -- this only shows them.
export type Challenge = {
  id: string;
  title: string;
  description: string | null;
  kind: "weekdays" | "order_count";
  period: "week" | "month";
  weekdays: number[] | null;
  bonus_points: number;
  min_subtotal: number | null;
  progress: number;
  target: number;
  done_days: number[];
  completed: boolean;
  period_end: string;
};

const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// This week's / month's challenges and the signed-in customer's progress
// (none for a guest). Null while loading.
export function useChallenges(key: string | null): Challenge[] | null {
  const [state, setState] = useState<{ key: string | null; list: Challenge[] } | null>(null);
  useEffect(() => {
    if (key === null) return;
    let cancelled = false;
    browserSupabase()
      .rpc("get_my_challenges")
      .then(({ data }) => !cancelled && setState({ key, list: ((data ?? []) as Challenge[]).map((c) => ({ ...c, done_days: c.done_days ?? [] })) }));
    return () => {
      cancelled = true;
    };
  }, [key]);
  return state && state.key === key ? state.list : null;
}

// "Ends tonight", "Ends Sunday", "Ends Dec 31" -- on the stores' clock.
export function endsLabel(periodEnd: string, now = new Date()): string {
  const [y, m, d] = periodEnd.split("-").map(Number);
  const today = storeParts(now);
  const days = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(today.year, today.month, today.day)) / 86400000);
  if (days <= 0) return "Ends tonight";
  if (days < 7) return `Ends ${DAY_LONG[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}`;
  return `Ends ${new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-CA", { month: "short", day: "numeric", timeZone: "UTC" })}`;
}

// The steps of a challenge, as marks: the days it wants (Tue, Wed), or one
// dot per visit. `pending`: the step this order will fill once it's picked
// up (the order page) -- the day it's for, or the next dot -- shown dashed.
function Steps({ c, pending, showProgress }: { c: Challenge; pending: Pending; showProgress: boolean }) {
  if (c.kind === "weekdays" && c.weekdays?.length) {
    return (
      <ul className="flex flex-wrap gap-1.5" aria-hidden>
        {c.weekdays.map((d) => {
          const done = showProgress && (c.completed || c.done_days.includes(d));
          const soon = !done && pending?.day === d;
          return (
            <li
              key={d}
              className={`flex h-8 min-w-11 items-center justify-center gap-1 rounded-full px-2.5 text-[12px] font-extrabold uppercase tracking-wide ${
                done ? "bg-gold text-ink" : soon ? "border-2 border-dashed border-gold bg-gold/20 text-ink" : "bg-white text-stone-500 ring-1 ring-stone-300"
              }`}
            >
              {done && <Check className="size-3.5" strokeWidth={3} />}
              {DAY[d]}
            </li>
          );
        })}
      </ul>
    );
  }
  const filled = showProgress ? (c.completed ? c.target : c.progress) : 0;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-hidden>
      {Array.from({ length: Math.min(c.target, 12) }, (_, i) => (
        <li
          key={i}
          className={`flex size-8 items-center justify-center rounded-full text-[12px] font-extrabold ${
            i < filled ? "bg-gold text-ink" : pending && i === filled ? "border-2 border-dashed border-gold bg-gold/20 text-ink" : "bg-white text-stone-400 ring-1 ring-stone-300"
          }`}
        >
          {i < filled ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
        </li>
      ))}
    </ul>
  );
}

// What a placed order will add to a challenge once it's picked up: the
// day it's for (a days challenge), or just one more visit.
export type Pending = { day?: number } | null;

// One challenge. For someone not signed in, just what it is.
export function ChallengeCard({ c, member = true, pending = null }: { c: Challenge; member?: boolean; pending?: Pending }) {
  const done = member && c.completed;
  const left = c.target - c.progress;
  const status = !member
    ? `Members only · ${endsLabel(c.period_end)}`
    : done
    ? `Done! ${c.period === "week" ? "A new one starts Monday." : "A new one starts next month."}`
    : pending
    ? `${c.progress + 1} of ${c.target} once your order's picked up`
    : left === c.target
    ? `${endsLabel(c.period_end)}`
    : `${c.progress} of ${c.target} · ${left === 1 ? "1 to go" : `${left} to go`} · ${endsLabel(c.period_end)}`;
  return (
    <li className={`flex flex-col gap-3 rounded-xl p-4 ring-1 ${done ? "bg-emerald-50 ring-emerald-200" : "bg-white ring-stone-200"}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-bold leading-snug text-ink">{c.title}</p>
          {c.description && <p className="mt-0.5 text-[13px] leading-5 text-stone-500">{c.description}</p>}
        </div>
        <span
          className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-extrabold tabular-nums ${done ? "bg-emerald-600 text-white" : "bg-ink text-gold"}`}
        >
          {done ? <Check className="size-3.5" strokeWidth={3} aria-hidden /> : <Trophy className="size-3.5" aria-hidden />}+{c.bonus_points.toLocaleString("en-CA")}
        </span>
      </div>
      <Steps c={c} pending={pending} showProgress={member} />
      <p className={`text-[13px] font-semibold ${done ? "text-emerald-800" : "text-stone-500"}`}>
        {status}
        {member && !done && Number(c.min_subtotal) > 0 && <span className="font-normal"> · orders of ${Number(c.min_subtotal).toFixed(0)}+</span>}
      </p>
    </li>
  );
}
