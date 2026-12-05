"use client";

import { useEffect, useState } from "react";
import { Loader2, Lock, Tag, X } from "lucide-react";
import { browserSupabase } from "@/lib/browser-supabase";
import { cart, type CartState } from "@/lib/cart";
import { appliedPromoFromRow, evaluatePromo, promoValue, type PromoRow } from "@/lib/ordering/promo";
import { money } from "@/lib/format";
import { isDealUsed, useUsedDealCodes } from "@/lib/ordering/used-deals";

// A typed code (a deal's, or a friend's referral code for accounts), the
// applied one with what it's doing right now, and the deals on offer. Each
// deal is checked against the order as it is: the ones that work now come
// first, say what they save, and apply with a tap (the one that saves the
// most marked "Best deal"); one that's unlocked and only waiting for its
// free items ("2 free pops") can be applied too; the rest are locked and
// say what's missing ("Add $54.20 more").
export default function PromoBox({
  c,
  discount,
  unmetReason,
  userId,
  isMember,
}: {
  c: CartState;
  discount: number;
  unmetReason: string | null;
  userId: string | null;
  isMember: boolean;
}) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offers, setOffers] = useState<PromoRow[]>([]);

  useEffect(() => {
    if (!c.storeId) return;
    let cancelled = false;
    browserSupabase()
      .from("promotions")
      .select("*")
      .eq("is_active", true)
      .or(`location_id.eq.${c.storeId},location_id.is.null`)
      .then(({ data }) => {
        if (cancelled || !data) return;
        // Free-item rewards are claimed in the app (they need an item picked);
        // "buy 2, get 2 free" deals are shown.
        setOffers(
          (data as PromoRow[]).filter(
            (p) => (Number(p.discount_percent ?? 0) < 100 || Number(p.unlock_item_count) > 0) && (!p.expires_at || Date.parse(p.expires_at) > Date.now())
          )
        );
      });
    return () => {
      cancelled = true;
    };
  }, [c.storeId, userId]);

  const apply = async (row: PromoRow) => {
    if (row.single_use !== false && userId) {
      const { count } = await browserSupabase().from("orders").select("id", { count: "exact", head: true }).eq("user_id", userId).ilike("promo_code", row.code);
      if ((count ?? 0) > 0) throw new Error("You've already used this code.");
    }
    cart.setPromo(appliedPromoFromRow(row));
    setCode("");
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const typed = code.trim();
    if (!typed) return;
    setBusy(true);
    setError(null);
    try {
      const supabase = browserSupabase();
      const { data, error: findError } = await supabase.from("promotions").select("*").ilike("code", typed).eq("is_active", true).maybeSingle();
      if (findError) throw findError;
      let row = data as PromoRow | null;
      // Not a deal's code: maybe a friend's (Give $5, Get $5) -- accounts only.
      if (!row && isMember) {
        const { data: friend, error: friendError } = await supabase.rpc("redeem_referral_code", { p_code: typed });
        if (friendError) throw new Error(friendError.message.replace(/ \(on the Profile tab\)| from the Profile tab/g, ""));
        row = (friend as PromoRow) ?? null;
      }
      if (!row) throw new Error("That code doesn't exist or is no longer active.");
      if (Number(row.discount_percent ?? 0) >= 100 && !(Number(row.unlock_item_count) > 0)) throw new Error("That's a free-item reward. Claim it in the Al Panino's app.");
      await apply(row);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't apply that code.");
    } finally {
      setBusy(false);
    }
  };

  // Not the one that's on, and not one they've already used -- each with
  // what it'd do for this order (free reward items don't count toward a
  // deal, as in cartTotals).
  const used = useUsedDealCodes();
  const paid = c.lines.filter((l) => !l.rewardCode);
  const rank = (x: { check: { discount: number; addFree?: boolean } }) => (x.check.discount > 0 ? 0 : x.check.addFree ? 1 : 2);
  const others = offers
    .filter((o) => o.code.toLowerCase() !== c.promo?.code.toLowerCase() && !isDealUsed(o, used))
    .map((row) => ({ row, check: evaluatePromo(paid, appliedPromoFromRow(row), c.mode, c.storeId) }))
    .sort((a, b) => rank(a) - rank(b) || b.check.discount - a.check.discount)
    .slice(0, 4);
  // "Best deal": the one that saves the most, when there's a choice -- or
  // when it saves more than the one that's on.
  const ready = others.filter((x) => x.check.discount > 0);
  const best = ready.length && (ready.length > 1 || (c.promo && ready[0].check.discount > discount)) ? ready[0].row.code : null;

  return (
    <div>
      {c.promo ? (
        <div className={`flex items-start gap-3 rounded-xl p-4 ring-1 ${discount > 0 ? "bg-emerald-50 ring-emerald-200" : "bg-amber-50 ring-amber-200"}`}>
          <Tag className={`mt-0.5 size-5 shrink-0 ${discount > 0 ? "text-emerald-700" : "text-amber-700"}`} aria-hidden />
          <div className="flex-1">
            <p className="text-[15px] font-bold text-ink">
              {c.promo.title} <span className="ml-1 rounded bg-white/70 px-1.5 py-0.5 font-mono text-[12px] text-stone-600">{c.promo.code}</span>
            </p>
            <p className={`mt-0.5 text-[14px] ${discount > 0 ? "text-emerald-800" : "text-amber-900"}`}>{discount > 0 ? `You're saving ${money(discount)}.` : unmetReason}</p>
          </div>
          <button type="button" onClick={() => cart.setPromo(null)} className="rounded-md p-1 text-stone-500 hover:bg-white/60 hover:text-ink" aria-label="Remove deal">
            <X className="size-4" />
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="flex gap-2">
          <label className="flex-1">
            <span className="sr-only">Promo code</span>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="Promo or friend code"
              autoCapitalize="characters"
              className="w-full rounded-lg border border-stone-300 bg-white px-3.5 py-3 font-mono text-[15px] uppercase tracking-wide outline-none placeholder:font-sans placeholder:normal-case placeholder:tracking-normal focus:border-brand focus:ring-4 focus:ring-brand/10"
            />
          </label>
          <button type="submit" disabled={busy || !code.trim()} className="inline-flex min-w-24 items-center justify-center rounded-lg bg-ink px-5 text-[14px] font-extrabold uppercase tracking-wide text-white hover:bg-black disabled:opacity-40">
            {busy ? <Loader2 className="size-4 animate-spin" aria-label="Applying" /> : "Apply"}
          </button>
        </form>
      )}
      {error && <p className="mt-2 text-[14px] font-medium text-brand" role="alert">{error}</p>}

      {others.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-bold uppercase tracking-wide text-stone-500">{c.promo ? "Or swap for" : "Deals you can use"}</p>
          {/* grid-cols-1: a long deal name wraps instead of pushing its tile wider than the screen. */}
          <ul className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {others.map(({ row: o, check }) => {
              const value = promoValue(appliedPromoFromRow(o));
              const usable = check.discount > 0 || !!check.addFree;
              const isBest = best === o.code;
              return (
                <li key={o.code} className="relative">
                  {isBest && (
                    <span className="absolute -top-2 right-3 z-10 rounded-full bg-gold px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-ink shadow-sm">
                      Best deal
                    </span>
                  )}
                  {usable ? (
                    <button
                      type="button"
                      onClick={() => apply(o).catch((err) => setError(err.message))}
                      className={`group flex h-full w-full items-center gap-3 rounded-xl border bg-white p-3 text-left transition hover:border-brand ${
                        isBest ? "border-gold ring-1 ring-gold" : "border-dashed border-stone-300"
                      }`}
                    >
                      <span className="shrink-0 rounded-md bg-brand px-2 py-1.5 text-center text-[11px] font-extrabold leading-tight text-white">{value}</span>
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 block text-[14px] font-bold leading-snug text-ink">{o.title}</span>
                        <span className="block text-[12px] font-semibold text-brand">
                          {check.discount > 0 ? <>Saves {money(check.discount)}</> : check.short}
                          <span className="uppercase tracking-wide group-hover:underline"> · Apply</span>
                        </span>
                      </span>
                    </button>
                  ) : (
                    // Not yet: what's missing, and no tap.
                    <div className="flex h-full w-full items-center gap-3 rounded-xl border border-dashed border-stone-200 bg-stone-50 p-3">
                      <span className="shrink-0 rounded-md bg-stone-300 px-2 py-1.5 text-center text-[11px] font-extrabold leading-tight text-white">{value}</span>
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 block text-[14px] font-bold leading-snug text-stone-500">{o.title}</span>
                        <span className="flex items-center gap-1 text-[12px] font-semibold text-stone-500">
                          <Lock className="size-3 shrink-0" aria-hidden />
                          {check.short}
                        </span>
                      </span>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
