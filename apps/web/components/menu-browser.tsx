"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import OrderableCard from "./ordering/orderable-card";
import OrderPanel from "./ordering/order-panel";
import { isQuickAdd } from "@/lib/ordering/quick-add";
import { BADGE_TAGS, DIETARY_LABELS, matchesFilters, type BadgeTag } from "@/lib/dietary";
import { DietaryDisclaimer, DietaryFilterButton } from "./dietary";

type Item = {
  id: string;
  name: string;
  description: string | null;
  base_price: number;
  image_url: string | null;
  location_id: string;
  dietary_tags?: string[] | null;
};
type Section = { category: { id: string; name: string }; items: Item[] };

// The menu as a website shows it: a category bar across the full width that
// stays under the header (the one being looked at underlined), search at
// its end, the items in a wide grid, and -- on big screens -- "Your Order"
// alongside.
export default function MenuBrowser({ sections, storeName, mode }: { sections: Section[]; storeName: string; mode: "pickup" | "delivery" }) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(sections[0]?.category.id ?? "");
  const bar = useRef<HTMLElement>(null);
  // Vegetarian / Gluten-free / Spicy: only items with every one chosen.
  const [filters, setFilters] = useState<BadgeTag[]>([]);
  const toggleFilter = (tag: BadgeTag) => setFilters((f) => (f.includes(tag) ? f.filter((t) => t !== tag) : [...f, tag]));

  // How many items each filter has (a filter with none isn't offered --
  // nothing shows until the menu's items are tagged).
  const counts = useMemo(() => {
    const all = sections.flatMap((s) => s.items);
    return Object.fromEntries(BADGE_TAGS.map((t) => [t, all.filter((i) => (i.dietary_tags || []).includes(t)).length])) as Record<BadgeTag, number>;
  }, [sections]);

  const q = query.trim().toLowerCase();
  const filtering = q.length > 0 || filters.length > 0;
  const shown = useMemo(
    () =>
      filtering
        ? sections
            .map((s) => ({
              ...s,
              items: s.items.filter(
                (i) =>
                  (!q || i.name.toLowerCase().includes(q) || (i.description ?? "").toLowerCase().includes(q)) &&
                  matchesFilters(i.dietary_tags, filters)
              ),
            }))
            .filter((s) => s.items.length > 0)
        : sections,
    [sections, q, filters, filtering]
  );
  const resultCount = shown.reduce((n, s) => n + s.items.length, 0);
  // "vegetarian, gluten-free", for the count line.
  const filterWords = filters.map((t) => DIETARY_LABELS[t].toLowerCase()).join(", ");

  // Arriving with #<section> (the home page's "What are you craving?" tiles,
  // a deal): straight to that section once the menu is on screen -- if it
  // opened behind its loading screen, the browser's own jump found nothing
  // to jump to. Once more shortly after, in case anything above it grew,
  // unless they've started scrolling by then. (The category bar's own links
  // glide there as usual.)
  useEffect(() => {
    let moved = false;
    const stop = () => (moved = true);
    const go = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      const target = id ? document.getElementById(id) : null;
      if (target) target.scrollIntoView({ block: "start", behavior: "instant" });
    };
    go();
    const again = window.setTimeout(() => !moved && go(), 400);
    window.addEventListener("wheel", stop, { once: true, passive: true });
    window.addEventListener("touchstart", stop, { once: true, passive: true });
    window.addEventListener("keydown", stop, { once: true });
    return () => {
      window.clearTimeout(again);
      window.removeEventListener("wheel", stop);
      window.removeEventListener("touchstart", stop);
      window.removeEventListener("keydown", stop);
    };
  }, []);

  // The section being looked at: the last one whose heading has passed under
  // the category bar -- worked out from where they are, so it's right
  // scrolling up as well as down, and after jumping back to the top.
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const line = (bar.current?.getBoundingClientRect().bottom ?? 0) + 96;
      let current = shown[0]?.category.id ?? "";
      for (const s of shown) {
        const top = document.getElementById(s.category.id)?.getBoundingClientRect().top;
        if (top != null && top <= line) current = s.category.id;
      }
      // The very end of the menu can be too short for its heading to get there.
      const end = document.getElementById("menu-items")?.getBoundingClientRect().bottom;
      if (end != null && end <= window.innerHeight && shown.length) current = shown[shown.length - 1].category.id;
      setActive(current);
    };
    const onScroll = () => (frame ||= requestAnimationFrame(update));
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [shown]);

  // On a phone the category bar is wider than the screen: it follows along,
  // so the one being looked at is always in it.
  useEffect(() => {
    const list = bar.current?.querySelector("ul");
    const link = list?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!list || !link || list.scrollWidth <= list.clientWidth) return;
    const box = list.getBoundingClientRect();
    const at = link.getBoundingClientRect();
    list.scrollTo({
      left: list.scrollLeft + at.left - box.left - (box.width - at.width) / 2,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }, [active]);

  return (
    <>
      <nav ref={bar} aria-label="Menu categories" className="sticky top-[var(--header-height)] z-30 border-b border-stone-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-stretch gap-4 px-4 sm:px-6">
          <ul className="flex min-w-0 flex-1 items-stretch gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {shown.map(({ category }) => {
              const on = active === category.id;
              return (
                <li key={category.id} className="flex shrink-0">
                  <a
                    href={`#${category.id}`}
                    aria-current={on ? "true" : undefined}
                    className={`flex items-center border-b-[3px] px-3 py-3.5 text-[13.5px] font-extrabold uppercase tracking-[0.06em] transition-colors ${
                      on ? "border-brand text-brand" : "border-transparent text-stone-600 hover:text-ink"
                    }`}
                  >
                    {category.name}
                  </a>
                </li>
              );
            })}
          </ul>
          <label className="relative hidden w-64 shrink-0 self-center md:block">
            <span className="sr-only">Search the menu</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-stone-400" aria-hidden />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search the menu"
              className="w-full rounded-lg border border-stone-300 bg-white py-2 pl-9 pr-9 text-[14px] text-ink outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/10"
            />
            {!!query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-1.5 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-stone-500 hover:bg-cream-deep"
                aria-label="Clear search"
              >
                <X className="size-4" />
              </button>
            )}
          </label>
        </div>
      </nav>

      <div className="mx-auto max-w-7xl px-4 pb-20 sm:px-6 lg:grid lg:grid-cols-[1fr_320px] lg:gap-10">
        <div>
          {/* Phones: search under the category bar */}
          <label className="relative mt-4 block md:hidden">
            <span className="sr-only">Search the menu</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-stone-400" aria-hidden />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search the menu"
              className="w-full rounded-lg border border-stone-300 bg-white py-3 pl-9 pr-3 text-[15px] text-ink outline-none focus:border-brand focus:ring-4 focus:ring-brand/10"
            />
          </label>

          {/* Filters: Vegetarian, Gluten-free, Spicy */}
          {BADGE_TAGS.some((t) => counts[t] > 0) && (
            <div className="mt-3 md:mt-6">
              {/* Phones: one line that slides, rather than two rows before the food. */}
              <div className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden" role="group" aria-label="Filter the menu">
                {BADGE_TAGS.filter((t) => counts[t] > 0).map((tag) => (
                  <DietaryFilterButton key={tag} tag={tag} on={filters.includes(tag)} count={counts[tag]} onToggle={() => toggleFilter(tag)} />
                ))}
                {filters.length > 0 && (
                  <button type="button" onClick={() => setFilters([])} className="shrink-0 px-1.5 text-[13px] font-bold text-brand underline underline-offset-2 hover:text-brand-dark">
                    Clear filters
                  </button>
                )}
              </div>
              {filters.length > 0 && <DietaryDisclaimer className="mt-3 max-w-3xl" />}
            </div>
          )}

          {filtering && (
            <p className="mt-6 text-sm font-semibold text-stone-500" aria-live="polite">
              {resultCount === 0
                ? q
                  ? `Nothing ${filterWords ? `${filterWords} ` : ""}matches "${query.trim()}".`
                  : `No items are ${filters.map((t) => DIETARY_LABELS[t].toLowerCase()).join(" and ")}.`
                : `${resultCount} ${filterWords ? `${filterWords} ` : ""}${resultCount === 1 ? (q ? "match" : "item") : q ? "matches" : "items"}${q ? ` for "${query.trim()}"` : ""}`}
            </p>
          )}

          <div id="menu-items" className="scroll-mt-32 space-y-12 pt-6 md:space-y-14 md:pt-8">
            {shown.map(({ category, items }, sectionIndex) => {
              // Drinks and sauces: slim rows, straight into the order, no pop-up.
              const quick = isQuickAdd(category.name);
              const row = quick ? (items.some((i) => i.image_url) ? "photo" : "plain") : undefined;
              return (
              <section key={category.id} aria-labelledby={`${category.id}-title`}>
                <div id={category.id} className="flex scroll-mt-14 items-baseline justify-between gap-3 border-b border-stone-200 pb-3">
                  <h2 id={`${category.id}-title`} className="font-display text-[1.9rem] font-extrabold tracking-tight text-ink">
                    {category.name}
                  </h2>
                  <span className="text-sm font-semibold text-stone-500">
                    {items.length} {items.length === 1 ? "item" : "items"}
                  </span>
                </div>
                <div className={quick ? "mt-5 grid gap-2.5 sm:grid-cols-2 sm:gap-3 xl:grid-cols-3" : "mt-5 grid grid-cols-2 gap-3 sm:gap-5 md:mt-6 md:grid-cols-3"}>
                  {items.map((item, i) => (
                    // The first row is on screen when the page opens: its photos load first.
                    <OrderableCard
                      key={item.id}
                      item={item}
                      priority={sectionIndex === 0 && i < 3}
                      sizes="(min-width: 1280px) 280px, (min-width: 768px) 30vw, 50vw"
                      row={row}
                      quickAdd={quick ? { category, store: { id: item.location_id, name: storeName } } : undefined}
                    />
                  ))}
                </div>
              </section>
              );
            })}
          </div>
        </div>

        {/* Big screens: the order, alongside the menu */}
        <aside className="hidden pt-8 lg:block" aria-label="Your order">
          <OrderPanel storeName={storeName} mode={mode} />
        </aside>
      </div>
    </>
  );
}
