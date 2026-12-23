import type { Category, MenuItem, Store } from "./menu";
import { DAY_NAMES, hoursForDate, specialDays } from "./hours";

export const SITE_URL = "https://alpaninos.com";

// "525 Richmond St, London, ON N6A 3E8" -> street, city, province, postcode.
function postalAddress(address: string | null) {
  if (!address) return undefined;
  const [street, city, rest] = address.split(",").map((part) => part.trim());
  const match = rest?.match(/^([A-Z]{2})\s*([A-Z]\d[A-Z]\s?\d[A-Z]\d)?$/i);
  return {
    "@type": "PostalAddress",
    streetAddress: street,
    addressLocality: city,
    addressRegion: match?.[1] ?? "ON",
    ...(match?.[2] ? { postalCode: match[2].toUpperCase() } : {}),
    addressCountry: "CA",
  };
}

// "(548) 866-0420" -> "+15488660420", the form search engines ask for.
function internationalPhone(phone: string): string {
  const digits = phone.replace(/[^0-9]/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return phone;
}

// Each store as a Restaurant for Google (local results, Maps, hours and
// "Order online" links), straight from the same data as the pages.
export function restaurantJsonLd(stores: Store[]) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${SITE_URL}/#organization`,
        name: "Al Panino's",
        url: SITE_URL,
        logo: `${SITE_URL}/logo.jpg`,
      },
      ...stores.map((store) => ({
        "@type": "Restaurant",
        "@id": `${SITE_URL}/locations#${store.id}`,
        name: `Al Panino's ${store.name}`,
        brand: { "@id": `${SITE_URL}/#organization` },
        url: `${SITE_URL}/locations`,
        image: [`${SITE_URL}/media/storefront.jpg`, `${SITE_URL}/media/hero-poster.jpg`],
        servesCuisine: ["Sandwiches", "Italian", "Paninos", "Wraps"],
        priceRange: "$$",
        acceptsReservations: false,
        hasMenu: `${SITE_URL}/menu?store=${store.id}`,
        ...(store.phone ? { telephone: internationalPhone(store.phone) } : {}),
        ...(store.address ? { address: postalAddress(store.address) } : {}),
        ...(store.latitude != null && store.longitude != null ? { geo: { "@type": "GeoCoordinates", latitude: store.latitude, longitude: store.longitude } } : {}),
        openingHoursSpecification: DAY_NAMES.flatMap((day) => {
          const hours = store.hours?.[day];
          return hours ? [{ "@type": "OpeningHoursSpecification", dayOfWeek: day.charAt(0).toUpperCase() + day.slice(1), opens: hours.open, closes: hours.close }] : [];
        }),
        // Holidays and other days with their own hours (closed: no times).
        ...(specialDays(store.hours).length
          ? {
              specialOpeningHoursSpecification: specialDays(store.hours).map(({ key }) => {
                const h = store.hours ? hoursForDate(store.hours, key) : null;
                return { "@type": "OpeningHoursSpecification", validFrom: key, validThrough: key, opens: h?.open ?? "00:00", closes: h?.close ?? "00:00" };
              }),
            }
          : {}),
        potentialAction: {
          "@type": "OrderAction",
          target: { "@type": "EntryPoint", urlTemplate: `${SITE_URL}/menu?store=${store.id}`, actionPlatform: ["http://schema.org/DesktopWebPlatform", "http://schema.org/MobileWebPlatform"] },
          deliveryMethod: ["http://purl.org/goodrelations/v1#DeliveryModePickUp", "http://purl.org/goodrelations/v1#DeliveryModeOwnFleet"],
        },
      })),
    ],
  };
}

// The menu as Google reads it (its sections, items, descriptions, photos
// and prices), from what the menu page shows, so it can show the items in
// search and Maps.
export function menuJsonLd(sections: { category: Category; items: MenuItem[] }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "Menu",
    "@id": `${SITE_URL}/menu#menu`,
    name: "Al Panino's Menu",
    url: `${SITE_URL}/menu`,
    inLanguage: "en-CA",
    hasMenuSection: sections.map(({ category, items }) => ({
      "@type": "MenuSection",
      name: category.name,
      hasMenuItem: items.map((item) => {
        const price = Number(item.base_price);
        return {
          "@type": "MenuItem",
          name: item.name,
          ...(item.description ? { description: item.description } : {}),
          ...(item.image_url ? { image: new URL(item.image_url, SITE_URL).href } : {}),
          ...(price > 0 ? { offers: { "@type": "Offer", price: price.toFixed(2), priceCurrency: "CAD" } } : {}),
        };
      }),
    })),
  };
}

// Structured data for a <script type="application/ld+json">, with "<"
// written so menu text can't end the script early.
export const jsonLd = (data: unknown) => JSON.stringify(data).replace(/</g, "\\u003c");
