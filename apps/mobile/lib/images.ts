import { PixelRatio } from 'react-native';
import { WEBSITE_URL } from './payments';

// Menu photos live in Supabase Storage at full size (often several MB, as
// they came off the camera). The website never sends those: its image
// service (Next.js on Vercel, /_next/image) shrinks each one to the size
// it's shown at and serves it as WebP from the CDN. The app asks the same
// service, so a 60-pixel thumbnail is a few KB instead of a few MB.
//
// Only Storage photos go through it (the service only accepts those --
// remotePatterns in apps/web/next.config.ts); anything else, or no
// website address in this build, loads as it is. components/Photo.tsx
// falls back to the original if the resized one fails.

// The widths the website's service makes (Next.js's imageSizes + deviceSizes).
const WIDTHS = [64, 96, 128, 256, 384, 640, 750, 828, 1080, 1200, 1920];

const isStoragePhoto = (uri: string) => /^https:\/\/[^/]+\.supabase\.co\/storage\/v1\/object\/public\//.test(uri);

// The photo at `uri`, sized for something `displayWidth` points wide on
// this phone's screen.
export function sizedPhoto(uri: string | null | undefined, displayWidth: number): string | null {
  if (!uri) return null;
  if (!WEBSITE_URL || !isStoragePhoto(uri)) return uri;
  const pixels = Math.ceil(displayWidth * PixelRatio.get());
  const width = WIDTHS.find((w) => w >= pixels) ?? WIDTHS[WIDTHS.length - 1];
  return `${WEBSITE_URL}/_next/image?url=${encodeURIComponent(uri)}&w=${width}&q=75`;
}

// Pictures the app carries itself, for what has no photo of its own, so
// they never depend on one being set in the database (a photo set there
// still wins):
//   * catering -- its packages on the menu and their own screens, cart
//     lines, past orders -- shows the AP logo;
//   * the Desserts tile shows the dessert photo (the same picture as
//     alpaninos.com/media/desserts.jpg, which is used for it in the
//     database: the app's own copy shows instantly, even offline).
export const AP_LOGO: number = require('../assets/logo.jpg');
const DESSERTS_PHOTO: number = require('../assets/desserts.jpg');

const isDesserts = (name: string | null | undefined) => /dessert/i.test(name ?? '');

// A menu section's tile picture.
export function categoryPhoto(category: {
  name?: string | null;
  image_url?: string | null;
  is_catering?: boolean | null;
}): string | number | null {
  if (isDesserts(category.name) && (!category.image_url || category.image_url.includes('/media/desserts.jpg'))) {
    return DESSERTS_PHOTO;
  }
  if (category.image_url) return category.image_url;
  if (category.is_catering) return AP_LOGO;
  return null;
}

// A menu item's picture: its photo, or the AP logo for catering.
export function itemPhoto(item: { image_url?: string | null; is_catering?: boolean | null }): string | number | null {
  return item.image_url || (item.is_catering ? AP_LOGO : null);
}
