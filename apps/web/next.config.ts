import type { NextConfig } from "next";

// Menu and category photos live in Supabase Storage. Allowing the project's
// own host (from NEXT_PUBLIC_SUPABASE_URL) means a local Supabase works too.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseHost = supabaseUrl ? new URL(supabaseUrl) : null;

const nextConfig: NextConfig = {
  images: {
    qualities: [75, 85],
    // Resized photos are kept for a week (the default is 4 hours): the app
    // asks this same service for its photos (apps/mobile/lib/images.ts), so
    // this keeps the resizing work -- and the image allowance -- low. A
    // photo replaced under the same file name can take up to a week to
    // change; upload it under a new name to show it at once.
    minimumCacheTTL: 604800,
    remotePatterns: [
      { protocol: "https", hostname: "*.supabase.co", pathname: "/storage/v1/object/public/**" },
      ...(supabaseHost
        ? [
            {
              protocol: supabaseHost.protocol.replace(":", "") as "http" | "https",
              hostname: supabaseHost.hostname,
              port: supabaseHost.port,
              pathname: "/storage/v1/object/public/**",
            },
          ]
        : []),
    ],
    // Only for previewing against a Supabase on this machine: the optimizer
    // won't fetch from local addresses.
    unoptimized: process.env.NEXT_PUBLIC_IMAGES_UNOPTIMIZED === "1",
  },
  // Browsers still ask for /favicon.ico on some pages; it's the site icon.
  async rewrites() {
    return [{ source: "/favicon.ico", destination: "/icon.png" }];
  },
};

export default nextConfig;
