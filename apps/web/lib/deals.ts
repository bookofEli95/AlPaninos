import "server-only";
import { publicSupabase } from "./supabase";

// Store-wide deals (promotions): what the website advertises. Personal
// prizes (a user_id), free-item rewards (100% off, picked in the app) and
// expired deals are left out -- the same rules as the app's Deals tab. A
// "buy 2, get 2 free" deal (unlock_item_count) is 100% off and shown.
export type Deal = {
  id: string;
  location_id: string | null;
  title: string;
  description: string | null;
  code: string | null;
  discount_percent: number | null;
  amount_off: number | null;
  min_order_amount: number | null;
  min_item_count: number | null;
  order_type: "pickup" | "delivery" | null;
  category_name: string | null;
  category_names: string[] | null;
  expires_at: string | null;
  user_id?: string | null;
  // One use per customer (the default) unless false.
  single_use?: boolean | null;
  max_discounted_items?: number | null;
  // "Buy 2, get 2 free": what the order needs first (lib/ordering/promo.ts).
  unlock_category_names?: string[] | null;
  unlock_item_count?: number | null;
};

const unlocks = (deal: Deal) => (Number(deal.unlock_item_count) || 0) > 0;

export async function getDeals(storeId: string | null): Promise<Deal[]> {
  let query = publicSupabase().from("promotions").select("*").eq("is_active", true).is("user_id", null);
  query = storeId ? query.or(`location_id.eq.${storeId},location_id.is.null`) : query.is("location_id", null);
  const { data, error } = await query;
  if (error) throw error;
  const now = Date.now();
  return ((data ?? []) as Deal[])
    .filter((d) => Number(d.discount_percent) < 100 || unlocks(d))
    .filter((d) => !d.expires_at || new Date(d.expires_at).getTime() > now)
    .sort(
      (a, b) =>
        (Number(b.discount_percent) || 0) - (Number(a.discount_percent) || 0) ||
        (Number(b.amount_off) || 0) - (Number(a.amount_off) || 0)
    );
}

// The big number on a deal: "25% OFF", "$3 OFF", "2 FREE", or "DEAL".
export function dealValue(deal: Deal): string {
  const pct = Number(deal.discount_percent) || 0;
  const amount = Number(deal.amount_off) || 0;
  if (pct >= 100) return deal.max_discounted_items ? `${deal.max_discounted_items} FREE` : "FREE";
  if (pct > 0) return `${Number.isInteger(pct) ? pct : pct.toFixed(1)}% OFF`;
  if (amount > 0) return `$${Number.isInteger(amount) ? amount : amount.toFixed(2)} OFF`;
  return "DEAL";
}

// The small print, in words: "Pickup orders · 2 or more · On orders of $20+ ·
// Ends Oct 31".
export function dealTerms(deal: Deal): string[] {
  const terms: string[] = [];
  if (deal.order_type === "pickup") terms.push("Pickup orders");
  if (deal.order_type === "delivery") terms.push("Delivery orders");
  if (unlocks(deal)) terms.push(`With ${deal.unlock_item_count} from ${(deal.unlock_category_names ?? []).join(" or ")}`);
  const min = Number(deal.min_item_count) || 0;
  if (min >= 2) terms.push(`When you get ${min} or more`);
  if (Number(deal.min_order_amount) > 0) terms.push(`On orders of $${Number(deal.min_order_amount).toFixed(0)}+`);
  if (deal.expires_at) {
    const ends = new Date(deal.expires_at).toLocaleDateString("en-CA", { month: "short", day: "numeric", timeZone: "America/Toronto" });
    terms.push(`Ends ${ends}`);
  }
  return terms;
}

// Which part of the menu a deal is on, if it's on one ("The Mob") -- for
// "buy 2, get 2 free", where to start (the sandwiches, not the drinks).
export function dealCategory(deal: Deal): string | null {
  return deal.unlock_category_names?.[0] ?? deal.category_names?.[0] ?? deal.category_name ?? null;
}
