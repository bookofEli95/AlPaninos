"use client";

import { useCallback, useEffect, useState, type ComponentType } from "react";
import Link from "next/link";
import { CakeSlice, Check, CupSoda, Gift, Loader2, Lock, Popcorn, Sandwich, X } from "lucide-react";
import FoodPhoto from "@/components/food-photo";
import { useModal } from "@/components/ordering/use-modal";
import { useOrdering } from "@/components/ordering/ordering-provider";
import { browserSupabase, useSession } from "@/lib/browser-supabase";
import { getCart, useCart } from "@/lib/cart";
import { REWARD_TIERS } from "@/lib/ordering/points";
import { money } from "@/lib/format";
import { ChallengeCard, useChallenges } from "./challenges";

// Each points tier: the database's name for it (redeem_points_reward), its
// name on the tracker ("Free" + short), and its picture.
const TIER_INFO: Record<number, { key: string; short: string; Icon: ComponentType<{ className?: string }> }> = {
  300: { key: "beverage", short: "Drink", Icon: CupSoda },
  800: { key: "dessert", short: "Dessert", Icon: CakeSlice },
  1000: { key: "specialty_fries", short: "Fries", Icon: Popcorn },
  2000: { key: "mob_item", short: "Mob Item", Icon: Sandwich },
};

type Prize = { code: string; title: string; description: string | null; category_name: string; item_name_patterns: string[] | null; expires_at: string | null };
type Choice = { id: string; name: string; base_price: number; image_url: string | null };

// The database calls the 300-point reward "Free Beverage"; it's redeemed
// here as "Free Drink", so it's shown as that everywhere.
const shownTitle = (title: string) => (title === "Free Beverage" ? "Free Drink" : title);

// Where a reward came from, from what the database wrote on it.
function source(prize: Prize): string {
  const d = (prize.description ?? "").toLowerCase();
  if (d.includes("welcome")) return "Your prize";
  if (d.includes("paninopoints")) return "From your points";
  if (d.includes("birthday")) return "Birthday treat";
  if (d.includes("friend")) return "Friend reward";
  return prize.description?.trim() || "Reward";
}

// The tracker: each reward sits in the middle of its own column, so its
// name can sit centered under it, and the track runs from the left edge
// (no points) to the last reward. Where each reward is along the track, and
// how much of the track the balance fills -- the stretch between two
// rewards fills as the points between them come in.
const TRACK_END = (REWARD_TIERS.length - 0.5) / REWARD_TIERS.length;
const stopAt = (i: number) => (i + 0.5) / (REWARD_TIERS.length - 0.5);
function trackFill(points: number): number {
  let cost0 = 0;
  let at0 = 0;
  for (let i = 0; i < REWARD_TIERS.length; i++) {
    const { cost } = REWARD_TIERS[i];
    if (points < cost) return (at0 + ((points - cost0) / (cost - cost0)) * (stopAt(i) - at0)) * 100;
    cost0 = cost;
    at0 = stopAt(i);
  }
  return 100;
}

// Beside the balance: what's next, and how far -- or that it's all theirs.
function NextUp({ points }: { points: number }) {
  const affordable = [...REWARD_TIERS].reverse().find((t) => points >= t.cost);
  const next = REWARD_TIERS.find((t) => points < t.cost);
  if (!next) {
    return (
      <>
        <strong className="text-white">Every reward unlocked.</strong> Treat yourself.
      </>
    );
  }
  return (
    <>
      {affordable && <>Enough for {affordable.one} now. </>}
      <strong className="text-white">{(next.cost - points).toLocaleString("en-CA")} more</strong> for {next.one}.
    </>
  );
}

// Choose the free item for a reward: what it covers at the order's store.
function RewardPicker({ prize, onClose }: { prize: Prize; onClose: () => void }) {
  const ref = useModal(true, onClose);
  const { openItem } = useOrdering();
  const [items, setItems] = useState<Choice[] | null>(null);
  const title = shownTitle(prize.title);

  useEffect(() => {
    (async () => {
      const supabase = browserSupabase();
      let storeId = getCart().storeId;
      if (!storeId) {
        const { data } = await supabase.from("locations").select("id").order("name").limit(1);
        storeId = data?.[0]?.id ?? null;
      }
      if (!storeId) return setItems([]);
      const { data: cats } = await supabase.from("menu_categories").select("id, name").eq("location_id", storeId);
      const cat = (cats ?? []).find((c) => c.name.trim().toLowerCase() === prize.category_name.trim().toLowerCase());
      if (!cat) return setItems([]);
      const { data } = await supabase
        .from("menu_items")
        .select("id, name, base_price, image_url")
        .eq("category_id", cat.id)
        .eq("is_available", true)
        // Not sold out today.
        .or(`sold_out_until.is.null,sold_out_until.lt.${new Date().toISOString()}`)
        .order("name");
      const patterns = (prize.item_name_patterns ?? []).map((p) => p.trim().toLowerCase());
      setItems(((data ?? []) as Choice[]).filter((i) => !patterns.length || patterns.includes(i.name.trim().toLowerCase())));
    })();
  }, [prize]);

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-ink/60 sm:items-center sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={`Choose your ${title}`} className="flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl bg-white outline-none sm:rounded-2xl">
        <div className="flex items-start justify-between gap-4 bg-ink px-6 py-5 text-white">
          <div>
            <p className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-gold">{title}</p>
            <h2 className="mt-1 font-display text-2xl font-extrabold">Pick your free item</h2>
          </div>
          <button type="button" onClick={onClose} className="rounded-md p-1.5 text-stone-300 hover:bg-white/10" aria-label="Close">
            <X className="size-5" />
          </button>
        </div>
        <div className="overflow-y-auto p-5">
          {!items && <Loader2 className="mx-auto my-10 size-7 animate-spin text-brand" aria-label="Loading" />}
          {items?.length === 0 && <p className="py-10 text-center text-stone-500">Nothing this reward covers is available at this store right now.</p>}
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {items?.map((i) => (
              <li key={i.id}>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    openItem(i.id, undefined, { code: prize.code, title });
                  }}
                  className="group block w-full overflow-hidden rounded-xl text-left ring-1 ring-stone-200 transition hover:ring-brand"
                >
                  <FoodPhoto src={i.image_url} alt="" sizes="220px" className="aspect-[4/3] w-full" />
                  <span className="block p-3">
                    <span className="block font-bold text-ink">{i.name}</span>
                    <span className="text-[13px]">
                      <span className="text-stone-400 line-through">{money(i.base_price)}</span> <span className="font-extrabold text-emerald-700">FREE</span>
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

// PaninoPoints for a signed-in member: the balance and how close the next
// reward is, every reward they hold (points, the welcome spin, a birthday
// treat) ready to add to the order, and the points rewards to redeem --
// each asks first, so a stray tap never spends points. Sized by the space
// it's given (the Rewards page, or the Account page's column).
export default function MyRewards() {
  const { ready, isMember, user } = useSession();
  const c = useCart();
  const [points, setPoints] = useState<number | null>(null);
  const [prizes, setPrizes] = useState<Prize[]>([]);
  const [asking, setAsking] = useState<number | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState<Prize | null>(null);
  // This week's / month's challenges (with progress, for a member).
  const challenges = useChallenges(ready ? (user?.id ?? "guest") : null);

  const load = useCallback(async (userId: string) => {
    const supabase = browserSupabase();
    const [p, r] = await Promise.all([
      supabase.from("profiles").select("panino_points").eq("id", userId).single(),
      supabase
        .from("promotions")
        .select("code, title, description, category_name, item_name_patterns, expires_at")
        .eq("user_id", userId)
        .eq("is_active", true)
        .eq("discount_percent", 100)
        .order("created_at"),
    ]);
    setPoints(p.data?.panino_points ?? 0);
    setPrizes(((r.data ?? []) as Prize[]).filter((x) => x.category_name && (!x.expires_at || Date.parse(x.expires_at) > Date.now())));
  }, []);

  useEffect(() => {
    if (ready && isMember && user) queueMicrotask(() => load(user.id));
  }, [ready, isMember, user, load]);

  if (!ready) return null;
  if (!isMember) {
    return (
      <div className="@container space-y-4">
        <ul className="grid gap-3 @md:grid-cols-2 @5xl:grid-cols-4">
          {REWARD_TIERS.map((t) => {
            const { Icon } = TIER_INFO[t.cost];
            return (
              <li key={t.cost} className="flex items-center gap-3 rounded-xl bg-white p-4 ring-1 ring-stone-200">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-cream-deep text-brand">
                  <Icon className="size-5" aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block font-bold leading-snug text-ink">{t.title}</span>
                  <span className="block text-[13px] leading-5 text-stone-500">{t.detail}</span>
                  <span className="block text-[13px] font-semibold text-stone-500">
                    <span className="text-brand">{t.cost.toLocaleString("en-CA")}</span> points
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
        {!!challenges?.length && (
          <div>
            <p className="text-[13px] font-extrabold uppercase tracking-[0.14em] text-stone-500">Plus bonus challenges</p>
            <ul className="mt-3 grid gap-3 @xl:grid-cols-2 @5xl:grid-cols-3">
              {challenges.map((c) => (
                <ChallengeCard key={c.id} c={c} member={false} />
              ))}
            </ul>
          </div>
        )}
        <div className="flex flex-col items-start gap-4 rounded-2xl bg-ink p-6 text-white @2xl:flex-row @2xl:items-center @2xl:justify-between @2xl:p-7">
          <p className="text-[17px] leading-7 text-stone-300">
            <strong className="text-white">Every $1 earns 10 points.</strong> Join free to start, or sign in to see your points and redeem them here.
          </p>
          <div className="flex shrink-0 gap-3">
            <Link href="/join" className="rounded-lg bg-gold px-5 py-3 text-[14px] font-extrabold uppercase tracking-wide text-ink hover:bg-white">
              Join Free
            </Link>
            <Link href="/signin?next=/rewards" className="rounded-lg bg-white px-5 py-3 text-[14px] font-extrabold uppercase tracking-wide text-ink hover:bg-cream">
              Sign In
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const balance = points ?? 0;

  const redeem = async (cost: number) => {
    setError(null);
    setBusy(cost);
    const { data, error: rpcError } = await browserSupabase().rpc("redeem_points_reward", { p_tier: TIER_INFO[cost].key });
    setBusy(null);
    setAsking(null);
    if (rpcError) return setError(rpcError.message === "Not enough points" ? "You don't have enough points for that one yet." : rpcError.message);
    await load(user!.id);
    const { data: prize } = await browserSupabase()
      .from("promotions")
      .select("code, title, description, category_name, item_name_patterns, expires_at")
      .eq("code", data.code)
      .single();
    if (prize) setPicking(prize as Prize);
  };

  // The same reward held more than once (two spin pops) is one card, "x2".
  const inOrder = new Set(c.lines.map((l) => l.rewardCode).filter(Boolean));
  const groups: { key: string; prizes: Prize[] }[] = [];
  for (const p of prizes) {
    const key = [shownTitle(p.title), p.category_name, (p.item_name_patterns ?? []).join(","), source(p)].join("|");
    const group = groups.find((g) => g.key === key);
    if (group) group.prizes.push(p);
    else groups.push({ key, prizes: [p] });
  }

  return (
    <div className="@container space-y-8">
      {/* ---- The balance, and the road to each reward ------------------ */}
      <div className="relative overflow-hidden rounded-2xl bg-ink p-6 text-white @2xl:p-8">
        {/* A warm glow in the corner. */}
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(90%_120%_at_100%_0%,rgba(255,199,44,0.14),transparent_60%)]" aria-hidden />
        <div className="relative flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
          <div>
            <p className="text-[12px] font-extrabold uppercase tracking-[0.16em] text-gold">Your PaninoPoints</p>
            <p className="mt-1 font-display text-5xl font-extrabold leading-none tabular-nums @2xl:text-6xl">{points === null ? "..." : balance.toLocaleString("en-CA")}</p>
          </div>
          {points !== null && (
            <p className="max-w-sm text-[15px] leading-6 text-stone-300 @2xl:text-right">
              <NextUp points={balance} />
            </p>
          )}
        </div>

        {/* The road to each reward. */}
        <div className="relative mt-8 @2xl:mt-10">
          <div className="absolute left-0 top-5 h-2 -translate-y-1/2 rounded-full bg-white/10" style={{ right: `${(1 - TRACK_END) * 100}%` }} aria-hidden>
            {(() => {
              const fill = points === null ? 0 : trackFill(balance);
              return (
                <>
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-gold/60 to-gold shadow-[0_0_14px_rgba(255,199,44,0.45)] transition-[width] duration-1000 ease-out"
                    style={{ width: `${fill}%` }}
                  />
                  {/* Where they are, between two rewards (on a phone the
                      stretches between them are too short for it). */}
                  {fill > 0 && fill < 100 && (
                    <span
                      className="absolute top-1/2 hidden size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_0_4px_rgba(255,199,44,0.35)] transition-[left] duration-1000 ease-out @2xl:block"
                      style={{ left: `${fill}%` }}
                    />
                  )}
                </>
              );
            })()}
          </div>
          <ol className="relative grid grid-cols-4">
            {REWARD_TIERS.map((t) => {
              const { short, Icon } = TIER_INFO[t.cost];
              const reached = points !== null && balance >= t.cost;
              const next = points !== null && !reached && REWARD_TIERS.find((x) => balance < x.cost) === t;
              return (
                <li key={t.cost} className="flex flex-col items-center px-0.5 text-center">
                  <span className="relative flex size-10 items-center justify-center">
                    {next && <span className="absolute inset-0 rounded-full bg-gold/30 motion-safe:animate-ping" aria-hidden />}
                    <span
                      className={`relative flex size-10 items-center justify-center rounded-full ring-4 ring-ink transition-colors ${
                        reached
                          ? "bg-gold text-ink shadow-[0_0_18px_rgba(255,199,44,0.45)]"
                          : next
                          ? "bg-ink text-gold outline outline-2 -outline-offset-2 outline-gold"
                          : "bg-stone-800 text-stone-500"
                      }`}
                    >
                      <Icon className="size-[18px]" aria-hidden />
                      {reached && (
                        <span className="absolute -right-1 -top-1 flex size-4 items-center justify-center rounded-full bg-white text-ink ring-2 ring-ink" aria-hidden>
                          <Check className="size-2.5" strokeWidth={4} />
                        </span>
                      )}
                    </span>
                  </span>
                  <span
                    className={`mt-3 text-[10px] font-extrabold uppercase leading-tight tracking-[0.04em] @xs:text-[11px] @xs:tracking-[0.08em] @2xl:text-[12px] ${
                      reached || next ? "text-white" : "text-stone-400"
                    }`}
                  >
                    <span className="block @2xl:inline">Free </span>
                    <span className="block whitespace-nowrap @2xl:inline">{short}</span>
                  </span>
                  <span className={`mt-1 whitespace-nowrap text-[11px] font-semibold tabular-nums @xs:text-[12px] ${reached ? "text-gold" : next ? "text-stone-300" : "text-stone-500"}`}>
                    {t.cost.toLocaleString("en-CA")} pts
                    <span className="sr-only">{reached ? ", unlocked" : `, ${(t.cost - balance).toLocaleString("en-CA")} to go`}</span>
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      </div>

      {/* ---- Rewards they hold ------------------------------------------ */}
      {groups.length > 0 && (
        <section aria-label="Ready to use">
          <h3 className="text-[13px] font-extrabold uppercase tracking-[0.14em] text-stone-500">Ready to use</h3>
          <ul className="mt-3 grid gap-3 @xl:grid-cols-2 @5xl:grid-cols-3">
            {groups.map(({ key, prizes: held }) => {
              const first = held[0];
              const added = held.filter((p) => inOrder.has(p.code)).length;
              const next = held.find((p) => !inOrder.has(p.code));
              const title = shownTitle(first.title);
              return (
                <li key={key} className="flex overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-stone-200">
                  <span className="relative flex w-14 shrink-0 items-center justify-center bg-brand text-white">
                    <Gift className="size-6" aria-hidden />
                    {held.length > 1 && (
                      <span className="absolute right-1.5 top-1.5 rounded-full bg-gold px-1.5 text-[12px] font-extrabold leading-5 text-ink" aria-label={`${held.length} of them`}>
                        ×{held.length}
                      </span>
                    )}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2.5 border-l-2 border-dashed border-stone-200 p-4">
                    <div className="min-w-[11rem] flex-1">
                      <p className="font-bold leading-snug text-ink">{title}</p>
                      <p className="mt-0.5 text-[13px] text-stone-500">
                        {source(first)}
                        {added > 0 && next ? ` · ${added} in your order` : ""}
                      </p>
                    </div>
                    {next ? (
                      <button
                        type="button"
                        onClick={() => setPicking(next)}
                        className="shrink-0 rounded-lg bg-brand px-3.5 py-2.5 text-[13px] font-extrabold uppercase tracking-wide text-white hover:bg-brand-dark"
                      >
                        Add to Order
                      </button>
                    ) : (
                      <span className="flex shrink-0 items-center gap-1.5 text-[13px] font-bold text-emerald-700">
                        <Check className="size-4" aria-hidden />
                        In your order
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* ---- Challenges: bonus points for coming back -------------------- */}
      {!!challenges?.length && (
        <section aria-label="Challenges">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h3 className="text-[13px] font-extrabold uppercase tracking-[0.14em] text-stone-500">Challenges</h3>
            <p className="text-[13px] text-stone-500">Bonus points on top of your 10 per $1. Orders count once they&apos;re picked up.</p>
          </div>
          <ul className="mt-3 grid gap-3 @xl:grid-cols-2 @5xl:grid-cols-3">
            {challenges.map((c) => (
              <ChallengeCard key={c.id} c={c} />
            ))}
          </ul>
        </section>
      )}

      {/* ---- Spend points ----------------------------------------------- */}
      <section aria-label="Spend your points">
        <h3 className="text-[13px] font-extrabold uppercase tracking-[0.14em] text-stone-500">Spend your points</h3>
        <ul className="mt-3 grid gap-3 @md:grid-cols-2 @5xl:grid-cols-4">
          {REWARD_TIERS.map((t) => {
            const { Icon } = TIER_INFO[t.cost];
            const can = points !== null && balance >= t.cost;
            const confirming = asking === t.cost;
            return (
              <li
                key={t.cost}
                className={`flex gap-3 rounded-xl bg-white p-4 ring-1 transition-shadow ${confirming ? "flex-col ring-2 ring-brand" : "items-center ring-stone-200 @md:flex-col @md:items-stretch"}`}
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span className={`flex size-11 shrink-0 items-center justify-center rounded-full ${can ? "bg-cream-deep text-brand" : "bg-stone-100 text-stone-400"}`}>
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-bold leading-snug text-ink">{t.title}</span>
                    <span className="block text-[13px] leading-5 text-stone-500">{t.detail}</span>
                    <span className="block text-[13px] font-semibold text-stone-500">
                      <span className={can ? "text-brand" : ""}>{t.cost.toLocaleString("en-CA")}</span> points
                      {!can && points !== null && <span className="@md:hidden"> · {(t.cost - balance).toLocaleString("en-CA")} more to go</span>}
                    </span>
                  </span>
                </div>
                {confirming ? (
                  <div className="rounded-lg bg-cream px-3 py-2.5">
                    <p className="text-[14px] font-semibold text-ink">
                      Use {t.cost.toLocaleString("en-CA")} points for {t.one}?
                    </p>
                    <div className="mt-2 flex justify-end gap-2">
                      <button type="button" onClick={() => setAsking(null)} disabled={busy !== null} className="rounded-md px-3 py-2 text-[13px] font-bold text-stone-600 hover:bg-white">
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => redeem(t.cost)}
                        disabled={busy !== null}
                        className="flex items-center gap-1.5 rounded-md bg-brand px-3.5 py-2 text-[13px] font-extrabold uppercase tracking-wide text-white hover:bg-brand-dark"
                      >
                        {busy === t.cost && <Loader2 className="size-4 animate-spin" aria-hidden />}
                        Redeem
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setAsking(t.cost);
                    }}
                    disabled={!can || busy !== null}
                    // On a narrow space a locked reward says how far off it is under its name instead.
                    className={`${can ? "flex" : "hidden @md:flex"} shrink-0 items-center justify-center gap-1.5 rounded-lg bg-brand px-4 py-2.5 text-[13px] font-extrabold uppercase tracking-wide text-white hover:bg-brand-dark disabled:bg-stone-100 disabled:font-bold disabled:normal-case disabled:tracking-normal disabled:text-stone-500`}
                  >
                    {!can && <Lock className="size-3.5" aria-hidden />}
                    {can ? "Redeem" : points === null ? "..." : `${(t.cost - balance).toLocaleString("en-CA")} more points`}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        {error && (
          <p className="mt-3 text-[14px] font-medium text-brand" role="alert">
            {error}
          </p>
        )}
      </section>
      {picking && <RewardPicker prize={picking} onClose={() => setPicking(null)} />}
    </div>
  );
}
