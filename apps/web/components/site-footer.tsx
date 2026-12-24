import Link from "next/link";
import { MapPin, Phone, Smartphone } from "lucide-react";
import { isComingSoon, whereWeAre } from "@/lib/launch";
import { getStores, type Store } from "@/lib/menu";
import BrandMark from "./brand-mark";
import Checkers from "./brand/checkers";
import FooterGate from "./footer-gate";
import StoreStatus from "./store-status";

const COLUMNS = [
  {
    title: "Order",
    links: [
      { href: "/menu", label: "Full Menu" },
      { href: "/deals", label: "Deals & Offers" },
      { href: "/catering", label: "Catering" },
    ],
  },
  {
    title: "PaninoPoints",
    links: [
      { href: "/rewards", label: "How It Works" },
      { href: "/join", label: "Join for Free" },
      { href: "/account", label: "My Account" },
    ],
  },
  {
    title: "Help",
    links: [
      { href: "/support", label: "Contact Us" },
      { href: "/locations", label: "Locations & Hours" },
      { href: "/privacy", label: "Privacy Policy" },
      { href: "/terms", label: "Terms & Legal" },
    ],
  },
];

function InstagramMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <rect x="2" y="2" width="20" height="20" rx="5.5" />
      <circle cx="12" cy="12" r="4.2" />
      <path d="M17.5 6.5h.01" />
    </svg>
  );
}

// The foot of every page: the brand and where the store is (its address,
// phone and whether it's open, from the database), the site's links, the
// app on its way, and the legal line -- under a strip of the shop's
// checkered paper. Checkout keeps only the legal line.
export default async function SiteFooter() {
  // The page is worth more than its footer: if the stores can't be read
  // right now, the footer just goes without them.
  const stores: Store[] = await getStores().catch(() => []);
  const open = stores.filter((s) => !isComingSoon(s));
  const legal = (
    <div className="flex flex-col items-center gap-2 border-t border-white/10 py-6 text-center text-[13px] sm:grid sm:grid-cols-[1fr_auto_1fr] sm:gap-6 sm:text-left">
      <p>&copy; {new Date().getFullYear()} Al Panino&apos;s. All rights reserved.</p>
      <a
        href="https://www.instagram.com/eli.the.goat/"
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Eli the Goat on Instagram (opens in a new tab)"
        title="Eli the Goat"
        className="inline-block rounded-full p-1.5 text-[20px] leading-none transition-transform duration-200 hover:-rotate-12 hover:scale-125 focus-visible:-rotate-12 focus-visible:scale-125"
      >
        <span aria-hidden>🐐</span>
      </a>
      <p className="sm:text-right">Proudly made in Ontario, Canada.</p>
    </div>
  );
  return (
    <footer className="bg-ink text-stone-400">
      <Checkers />
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <FooterGate>
          <div className="grid gap-x-8 gap-y-12 pb-12 pt-14 lg:grid-cols-[1.7fr_repeat(3,1fr)]">
            <div>
              <BrandMark tone="light" />
              <p className="mt-5 max-w-sm text-[15px] leading-7">
                Toasted paninos, wraps and loaded fries, made to order in {whereWeAre}.
              </p>
              {open.map((s) => (
                <address key={s.id} className="mt-5 space-y-2 text-[15px] not-italic">
                  {open.length > 1 && <p className="font-bold text-white">{s.name}</p>}
                  {s.address && (
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`Al Paninos ${s.address}`)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-start gap-2.5 py-0.5 transition-colors hover:text-gold"
                    >
                      <MapPin className="mt-1 size-4 shrink-0 text-gold" aria-hidden />
                      {s.address}
                    </a>
                  )}
                  {s.phone && (
                    <a href={`tel:${s.phone.replace(/[^\d+]/g, "")}`} className="flex items-center gap-2.5 py-0.5 transition-colors hover:text-gold">
                      <Phone className="size-4 shrink-0 text-gold" aria-hidden />
                      {s.phone}
                    </a>
                  )}
                  <StoreStatus storeId={s.id} hours={s.hours} tone="dark" />
                </address>
              ))}
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Link
                  href="/menu"
                  className="inline-flex rounded-lg bg-brand px-5 py-3 text-sm font-extrabold uppercase tracking-wide text-white transition-colors hover:bg-brand-dark"
                >
                  Order Now
                </Link>
                <a
                  href="https://www.instagram.com/al_paninos/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg px-4 py-3 text-sm font-bold text-white ring-1 ring-white/25 transition-colors hover:bg-white/10"
                >
                  <InstagramMark className="size-[18px]" />
                  @al_paninos
                </a>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 lg:contents">
              {COLUMNS.map((column) => (
                <nav key={column.title} aria-label={column.title}>
                  <h2 className="text-[13px] font-extrabold uppercase tracking-[0.12em] text-white">{column.title}</h2>
                  <ul className="mt-4 space-y-1.5">
                    {column.links.map((link) => (
                      <li key={link.label}>
                        <Link href={link.href} className="inline-block py-1 text-[15px] transition-colors hover:text-gold">
                          {link.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </nav>
              ))}
            </div>
          </div>

          <div className="mb-10 flex items-center gap-3 rounded-xl bg-white/[0.05] p-5">
            <Smartphone className="size-6 shrink-0 text-gold" aria-hidden />
            <p className="text-[15px] text-stone-300">
              <span className="font-bold text-white">The Al Panino&apos;s app</span> is coming soon to iPhone and Android, with Secret Mob drops.
            </p>
          </div>
        </FooterGate>
        {legal}
      </div>
    </footer>
  );
}
