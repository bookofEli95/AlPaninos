// What the website offers right now, in one place.
//
// Launch (Nov 30, 2026): everyday orders are pickup only and paid at the
// store, and only London takes online orders. Catering still offers pickup
// or delivery (the store calls to confirm). The full website -- delivery,
// every store -- is saved on the `full-website` branch; switching these
// back on brings it back.
export const LAUNCH = {
  // Everyday orders can be delivered.
  delivery: false,
  // The stores taking online orders (the start of their name); null = all.
  orderingStores: ["London"] as string[] | null,
  // Text-message order updates (needs a texting service such as Twilio).
  textUpdates: false,
  // The catering package to download, once it's in public/ (for example
  // "/media/al-paninos-catering.pdf").
  cateringPackage: null as string | null,
};

export const takesOnlineOrders = (store: { name: string }) =>
  !LAUNCH.orderingStores || LAUNCH.orderingStores.some((start) => store.name.toLowerCase().startsWith(start.toLowerCase()));

// "pickup" or "pickup or delivery", for the site's wording.
export const everydayModes = LAUNCH.delivery ? "pickup or delivery" : "pickup";

// Where you can order online: "St. Thomas & London" or "London".
export const orderingArea = LAUNCH.orderingStores ? LAUNCH.orderingStores.join(" & ") : "St. Thomas & London";
