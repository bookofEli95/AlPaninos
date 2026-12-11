// What the app offers right now, in one place -- the same as the website's
// apps/web/lib/launch.ts (keep the two in step).
//
// Launch: everyday orders are pickup only, and only London takes online
// orders; St. Thomas shows as coming soon. Catering still offers pickup or
// delivery (the store calls to confirm). Text-message updates are off until
// a texting service is set up. Switching these back on brings the rest back.
export const LAUNCH = {
  // Everyday orders can be delivered.
  delivery: false,
  // The stores taking online orders (the start of their name); null = all.
  orderingStores: ['London'] as string[] | null,
  // Stores that aren't open yet: shown with their name and COMING SOON only.
  comingSoon: ['St. Thomas'] as string[],
  // Text-message order updates (needs a texting service such as Twilio).
  textUpdates: false,
};

const startsWithAny = (name: string, starts: string[]) => starts.some((start) => name.toLowerCase().startsWith(start.toLowerCase()));

export const takesOnlineOrders = (store: { name: string }) => !LAUNCH.orderingStores || startsWithAny(store.name, LAUNCH.orderingStores);

export const isComingSoon = (store: { name: string }) => startsWithAny(store.name, LAUNCH.comingSoon);

// A choice of store ("Change" on Home, "Change Location" in More) only once
// more than one store takes online orders -- with London alone there's
// nothing to change to. They come back by themselves when St. Thomas is
// added to orderingStores above.
export const canChangeStore = !LAUNCH.orderingStores || LAUNCH.orderingStores.length > 1;

// Delivery: everyday orders only while LAUNCH.delivery is on; catering
// (per-person packages) always.
export const deliveryAllowed = (items: { perPerson?: boolean }[]) => LAUNCH.delivery || items.some((item) => !!item.perPerson);

// The store's catering menu (the same PDF as the website's catering page).
export const CATERING_MENU_URL = `${(process.env.EXPO_PUBLIC_WEBSITE_URL || 'https://alpaninos.com').replace(/\/+$/, '')}/media/al-paninos-catering-menu.pdf`;
