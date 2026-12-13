// A photo saved as a full address on this website
// (https://alpaninos.com/media/desserts.jpg -- e.g. a category's
// image_url) is one of the site's own files: given as its path
// (/media/desserts.jpg), the image service serves it. As a full address
// the service refuses it (it only fetches Supabase Storage from other
// addresses -- remotePatterns in next.config.ts), and the photo stayed
// blank. Anything else is left as it is.
const OWN_HOSTS = ["alpaninos.com", "www.alpaninos.com"];

export function photoSrc(src: string | null | undefined): string | null {
  if (!src) return null;
  try {
    const url = new URL(src);
    if (OWN_HOSTS.includes(url.hostname)) return `${url.pathname}${url.search}`;
  } catch {
    // Not a full address (already a path): fine as it is.
  }
  return src;
}
