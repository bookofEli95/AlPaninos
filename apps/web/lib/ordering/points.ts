// PaninoPoints -- the app's lib/points.ts: 10 points per $1 of the order's
// subtotal, credited once the order is completed (award_points_on_completion).
export const POINTS_PER_DOLLAR = 10;

// The same costs as redeem_points_reward(); `detail` is what each covers.
export const REWARD_TIERS = [
  { cost: 300, title: "Free Drink", one: "a free drink", detail: "Any drink" },
  { cost: 800, title: "Free Dessert", one: "a free dessert", detail: "Seasonal cheesecake or tiramisu" },
  { cost: 1000, title: "Free Specialty Fries", one: "free specialty fries", detail: "Greek, Philly and more" },
  { cost: 2000, title: "Free Mob Item", one: "a free Mob item", detail: "Any sandwich from The Mob" },
] as const;

export function pointsForSubtotal(subtotal: number): number {
  return Math.floor(subtotal * POINTS_PER_DOLLAR);
}

// "120 more for a free drink" -- or, past the top reward, that there's free
// food waiting (not a count: a big balance read "4167 free sandwiches").
export function pointsProgressLabel(balanceAfter: number): string {
  const next = REWARD_TIERS.find((t) => t.cost > balanceAfter);
  if (next) return `${(next.cost - balanceAfter).toLocaleString()} more for ${next.one}`;
  return "plenty for free food on your next order";
}

// Progress toward the next reward, 0-1.
export function pointsProgress(balance: number): { next: (typeof REWARD_TIERS)[number] | null; ratio: number } {
  const next = REWARD_TIERS.find((t) => t.cost > balance) ?? null;
  if (!next) return { next: null, ratio: 1 };
  const prevCost = [...REWARD_TIERS].reverse().find((t) => t.cost <= balance)?.cost ?? 0;
  return { next, ratio: (balance - prevCost) / (next.cost - prevCost) };
}

// What an order does for someone's points: the balance after it, the
// rewards it unlocks, and the one after. The bar covers only the stretch
// it's on -- from the last reward passed to the one it's heading for -- so
// it shows real ground covered (people speed up as a reward gets close),
// not 240 of 2,000.
export function pointsJourney(balance: number, earning: number) {
  const after = balance + earning;
  const unlocked = REWARD_TIERS.filter((t) => t.cost > balance && t.cost <= after);
  const next = REWARD_TIERS.find((t) => t.cost > after) ?? null;
  const goal = unlocked.length ? unlocked[unlocked.length - 1] : next;
  const from = [...REWARD_TIERS].reverse().find((t) => t.cost <= balance)?.cost ?? 0;
  const share = (n: number) => (goal ? Math.min(1, Math.max(0, (n - from) / (goal.cost - from))) : 1);
  return { after, unlocked, next, goal, had: share(balance), reach: share(after) };
}
