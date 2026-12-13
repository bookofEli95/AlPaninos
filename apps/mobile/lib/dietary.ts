// Dietary tags (menu_items.dietary_tags -- see the catering_tools
// migration), the same as the website's apps/web/lib/dietary.ts (keep the
// two in step). Set per item in the database, from each recipe:
//   vegetarian, gluten_free (made without gluten ingredients, and the fries
//   have their own fryer oil), spicy -- shown as badges on the menu photos
//   and as the menu's filters;
//   nuts, pork -- "Contains ..." on the item.
// An untagged item is not a promise either way, which is what
// DIETARY_DISCLAIMER tells customers.
export const DIETARY_LABELS: Record<string, string> = {
  vegetarian: 'Vegetarian',
  gluten_free: 'Gluten-free',
  spicy: 'Spicy',
  nuts: 'Contains Nuts',
  pork: 'Contains Pork',
};

// The badges on menu photos, and the menu's filters, in this order.
export const BADGE_TAGS = ['vegetarian', 'gluten_free', 'spicy'] as const;
export type BadgeTag = (typeof BADGE_TAGS)[number];

export const BADGE_STYLE: Record<BadgeTag, { color: string; short: string }> = {
  vegetarian: { color: '#15803D', short: 'V' },
  gluten_free: { color: '#B45309', short: 'GF' },
  spicy: { color: '#DC2626', short: 'Spicy' },
};

export const DIETARY_DISCLAIMER =
  "Tags show what each recipe lists. Gluten-free items are made without gluten ingredients, but our kitchen also handles gluten, nuts, pork and dairy, so we can't guarantee any item is free of them. Please ask us about allergies.";

export function dietaryLabels(tags: string[] | null | undefined): string[] {
  return (tags || []).map((t) => DIETARY_LABELS[t]).filter((l): l is string => !!l);
}

// The item's photo badges (vegetarian, gluten-free, spicy), in order.
export function badgeTags(tags: string[] | null | undefined): BadgeTag[] {
  return BADGE_TAGS.filter((t) => (tags || []).includes(t));
}

// Whether an item has every one of the chosen filters.
export function matchesFilters(tags: string[] | null | undefined, filters: BadgeTag[]): boolean {
  return filters.every((f) => (tags || []).includes(f));
}
