// Deals in the cart -- the app's lib/promoEligibility.ts rules, which
// place_order() in the database repeats when the order goes in (so the
// total here always matches what's charged).

export type AppliedPromo = {
  code: string;
  title: string;
  discountPercent: number | null;
  amountOff: number | null;
  // Category scope: a fixed category_id, one category_name, or a list of
  // category_names. All empty means the whole order.
  categoryId: string | null;
  categoryNames: string[];
  itemNamePatterns: string[] | null;
  maxDiscountAmount: number | null;
  minOrderAmount: number | null;
  minItemCount: number | null;
  maxDiscountedItems: number | null;
  orderType: "pickup" | "delivery" | null;
  locationId: string | null;
  singleUse: boolean;
  // "Buy 2, get 2 free": the order also needs unlockItemCount items from
  // these categories (2 Mob sandwiches or wraps for 2 free drinks). Not
  // there on a deal saved before these existed.
  unlockCategoryNames?: string[];
  unlockItemCount?: number | null;
};

export type PromoRow = {
  code: string;
  title: string;
  description?: string | null;
  discount_percent: number | string | null;
  amount_off: number | string | null;
  category_id?: string | null;
  category_name?: string | null;
  category_names?: string[] | null;
  item_name_patterns?: string[] | null;
  max_discount_amount?: number | string | null;
  min_order_amount?: number | string | null;
  min_item_count?: number | null;
  max_discounted_items?: number | null;
  order_type?: "pickup" | "delivery" | null;
  location_id?: string | null;
  single_use?: boolean | null;
  expires_at?: string | null;
  user_id?: string | null;
  is_active?: boolean;
  unlock_category_names?: string[] | null;
  unlock_item_count?: number | null;
};

const num = (v: unknown) => (v != null && v !== "" ? Number(v) : null);

export function appliedPromoFromRow(row: PromoRow): AppliedPromo {
  return {
    code: row.code,
    title: row.title,
    discountPercent: num(row.discount_percent),
    amountOff: num(row.amount_off),
    categoryId: row.category_id ?? null,
    categoryNames: [...(row.category_names ?? []), ...(row.category_name ? [row.category_name] : [])],
    itemNamePatterns: row.item_name_patterns?.length ? row.item_name_patterns : null,
    maxDiscountAmount: num(row.max_discount_amount),
    minOrderAmount: num(row.min_order_amount),
    minItemCount: row.min_item_count != null ? Number(row.min_item_count) : null,
    maxDiscountedItems: row.max_discounted_items != null ? Number(row.max_discounted_items) : null,
    orderType: row.order_type ?? null,
    locationId: row.location_id ?? null,
    singleUse: row.single_use !== false,
    unlockCategoryNames: row.unlock_category_names ?? [],
    unlockItemCount: row.unlock_item_count != null ? Number(row.unlock_item_count) : null,
  };
}

export type PromoLine = { quantity: number; unitPrice: number; categoryId: string; categoryName: string; name: string };

const money = (n: number) => `$${n.toFixed(2)}`;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// The discount right now and, when it's $0, what to do about it ("Add $4.50
// more to unlock this deal.") -- re-checked on every change to the order.
// `short` says the same in a few words, for a deal's tile at checkout ("Add
// $4.50 more"); `addFree` marks a deal that's unlocked and only waiting for
// the free items it gives ("Add 2 from Drinks, they're free").
export type PromoCheck = { discount: number; unmetReason: string | null; short: string | null; addFree?: boolean };

export function evaluatePromo(
  lines: PromoLine[],
  promo: AppliedPromo,
  orderType: "pickup" | "delivery",
  storeId: string | null
): PromoCheck {
  if (promo.locationId && storeId && promo.locationId !== storeId) {
    return { discount: 0, unmetReason: "This deal isn't available at this store.", short: "Not at this store" };
  }
  if (promo.orderType && promo.orderType !== orderType) {
    return {
      discount: 0,
      unmetReason: `This deal is for ${promo.orderType} orders only. Switch to ${promo.orderType} to use it.`,
      short: `For ${promo.orderType} orders only`,
    };
  }
  // "Buy 2, get 2 free": first, enough items from the categories that
  // unlock it.
  const unlockNeeded = promo.unlockItemCount ?? 0;
  if (unlockNeeded > 0) {
    const unlockNames = promo.unlockCategoryNames ?? [];
    const have = lines.filter((l) => unlockNames.some((n) => same(n, l.categoryName))).reduce((sum, l) => sum + l.quantity, 0);
    if (have < unlockNeeded) {
      const missing = unlockNeeded - have;
      const what = `Add ${missing} more from ${unlockNames.join(" or ")}`;
      return { discount: 0, unmetReason: `${what} to unlock this deal.`, short: what };
    }
  }
  const scoped = !!promo.categoryId || promo.categoryNames.length > 0;
  const eligible = lines.filter((line) => {
    if (scoped && !(line.categoryId === promo.categoryId || promo.categoryNames.some((n) => same(n, line.categoryName)))) return false;
    if (promo.itemNamePatterns && !promo.itemNamePatterns.some((p) => same(p, line.name))) return false;
    return true;
  });
  const eligibleCount = eligible.reduce((sum, l) => sum + l.quantity, 0);
  let eligibleSubtotal = eligible.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0);
  if (promo.maxDiscountedItems != null) {
    const units = eligible.flatMap((l) => Array<number>(l.quantity).fill(l.unitPrice)).sort((a, b) => a - b);
    eligibleSubtotal = units.slice(0, Math.max(0, promo.maxDiscountedItems)).reduce((sum, n) => sum + n, 0);
  }
  const subtotal = lines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0);
  const fromScope = scoped && promo.categoryNames.length ? ` from ${promo.categoryNames.join(" or ")}` : scoped ? " that qualifies" : "";

  if (promo.minItemCount && eligibleCount < promo.minItemCount) {
    const missing = promo.minItemCount - eligibleCount;
    const what = `Add ${missing} more item${missing === 1 ? "" : "s"}${fromScope}`;
    return { discount: 0, unmetReason: `${what} to unlock this deal.`, short: what };
  }
  if (promo.minOrderAmount && subtotal < promo.minOrderAmount) {
    const what = `Add ${money(promo.minOrderAmount - subtotal)} more`;
    return { discount: 0, unmetReason: `${what} to unlock this deal.`, short: what };
  }
  if (eligibleSubtotal <= 0) {
    // Free items ("2 free drinks"): what to add.
    const free = (promo.discountPercent ?? 0) >= 100 && promo.maxDiscountedItems ? promo.maxDiscountedItems : 0;
    if (free) {
      return {
        discount: 0,
        unmetReason: `Add ${free} item${free === 1 ? "" : "s"}${fromScope}. ${free === 1 ? "It's" : "They're"} free with this deal.`,
        short: `Add ${free}${fromScope}, ${free === 1 ? "it's" : "they're"} free`,
        addFree: true,
      };
    }
    return scoped
      ? { discount: 0, unmetReason: `Add an item${fromScope} to use this deal.`, short: `Add an item${fromScope}` }
      : { discount: 0, unmetReason: "Add items to your order to use this deal.", short: "Add items to your order" };
  }
  let discount = promo.amountOff != null ? Math.min(promo.amountOff, eligibleSubtotal) : eligibleSubtotal * ((promo.discountPercent ?? 0) / 100);
  if (promo.maxDiscountAmount != null) discount = Math.min(discount, promo.maxDiscountAmount);
  discount = Math.min(discount, subtotal);
  return { discount: Math.round(Number((discount * 100).toFixed(4))) / 100, unmetReason: null, short: null };
}

// "25% OFF", "$3 OFF", "2 FREE".
export function promoValue(p: { discountPercent: number | null; amountOff: number | null; maxDiscountedItems?: number | null }): string {
  if (Number(p.discountPercent) >= 100) return p.maxDiscountedItems ? `${p.maxDiscountedItems} FREE` : "FREE";
  if (p.discountPercent) return `${Number(p.discountPercent)}% OFF`;
  if (p.amountOff) return `$${Number(p.amountOff) % 1 ? Number(p.amountOff).toFixed(2) : Number(p.amountOff)} OFF`;
  return "DEAL";
}
