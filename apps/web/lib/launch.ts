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
  // Stores that aren't open yet: their cards show only the name, the map
  // and COMING SOON -- no hours, address, phone or buttons. (Start of the
  // name, like orderingStores.)
  comingSoon: ["St. Thomas"] as string[],
  // The catering menu to download (a file in public/), or null for none.
  cateringPackage: "/media/al-paninos-catering-menu.pdf" as string | null,
};

export const takesOnlineOrders = (store: { name: string }) =>
  !LAUNCH.orderingStores || LAUNCH.orderingStores.some((start) => store.name.toLowerCase().startsWith(start.toLowerCase()));

export const isComingSoon = (store: { name: string }) =>
  LAUNCH.comingSoon.some((start) => store.name.toLowerCase().startsWith(start.toLowerCase()));

// "pickup" or "pickup or delivery", for the site's wording.
export const everydayModes = LAUNCH.delivery ? "pickup or delivery" : "pickup";

// The towns with a store open now, for the words Google shows: "London",
// or "St. Thomas and London" once St. Thomas is open.
const TOWNS = ["St. Thomas", "London"];
export const openTowns = TOWNS.filter((town) => !isComingSoon({ name: town })).join(" and ");

// "London, Ontario (St. Thomas coming soon)", or "St. Thomas and London,
// Ontario" once nothing is coming soon.
export const whereWeAre = `${openTowns}, Ontario${LAUNCH.comingSoon.length ? ` (${LAUNCH.comingSoon.join(" and ")} coming soon)` : ""}`;

// Where you can order online: "St. Thomas & London" or "London".
export const orderingArea = LAUNCH.orderingStores ? LAUNCH.orderingStores.join(" & ") : "St. Thomas & London";
