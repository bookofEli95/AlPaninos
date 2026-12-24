import type { ReactNode } from "react";
import FoodPhoto from "./food-photo";
import { money, tidyDescription } from "@/lib/format";
import { DietaryBadges } from "./dietary";

// A menu item as a website product card: a wide photo, the name, a short
// description, and the price with an "Add to Order" button along the
// bottom. Cards in a row line up at the bottom. It sits inside the card's
// button, which takes its name from the parts with ids from `idBase`.
export default function ItemCard({
  item,
  idBase,
  badge,
  priority = false,
  sizes = "(min-width: 1280px) 300px, (min-width: 768px) 33vw, 50vw",
  cta,
  soldOut = false,
  row,
}: {
  item: {
    id: string;
    name: string;
    description?: string | null;
    base_price: number;
    image_url: string | null;
    sold_out_until?: string | null;
    // Vegetarian / gluten-free / spicy badges on the photo (lib/dietary.ts).
    dietary_tags?: string[] | null;
  };
  idBase: string;
  badge?: string | null;
  priority?: boolean;
  sizes?: string;
  // In place of the "Add to Order" button (a quick-add card's counter).
  cta?: ReactNode;
  // Sold out today: greyed out, and says so.
  soldOut?: boolean;
  // Drinks and sauces: a slim row instead of a card with a big photo --
  // with a small one ("photo") when the section has them.
  row?: "photo" | "plain";
}) {
  const description = tidyDescription(item.description);
  if (row) {
    return (
      <div className={`group flex h-full min-h-[68px] items-center gap-3 rounded-xl bg-white px-4 py-3 ring-1 ring-stone-200 transition-shadow ${soldOut ? "" : "hover:shadow-[0_8px_20px_-12px_rgba(0,0,0,0.3)]"}`}>
        {row === "photo" && <FoodPhoto src={item.image_url} alt="" sizes="48px" className={`-ml-1 size-12 shrink-0 rounded-lg ${soldOut ? "opacity-60 grayscale" : ""}`} />}
        <div className="min-w-0 flex-1">
          <h3 id={`${idBase}-name`} className={`font-display text-[17px] font-extrabold uppercase leading-tight tracking-[0.02em] ${soldOut ? "text-stone-500" : "text-ink"}`}>
            {item.name}
          </h3>
          {!!description && (
            <p id={`${idBase}-desc`} className="line-clamp-1 text-[12px] text-stone-500">
              {description}
            </p>
          )}
          <span id={`${idBase}-price`} className="text-[14px] font-bold tabular-nums text-stone-600">
            {money(item.base_price)}
          </span>
        </div>
        {soldOut ? (
          <span id={`${idBase}-cta`} className="rounded-lg bg-stone-100 px-3 py-2 text-[12px] font-extrabold uppercase tracking-wide text-stone-600">
            Sold out
          </span>
        ) : (
          cta ?? (
            <span id={`${idBase}-cta`} className="rounded-lg bg-brand px-3.5 py-2 text-[13px] font-extrabold uppercase tracking-wide text-white transition-colors group-hover:bg-brand-dark">
              Add
            </span>
          )
        )}
      </div>
    );
  }
  return (
    <div
      className={`group flex h-full flex-col overflow-hidden rounded-xl bg-white ring-1 ring-stone-200 transition-shadow duration-300 ${
        soldOut ? "" : "hover:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.25)]"
      }`}
    >
      <div className="relative overflow-hidden">
        <FoodPhoto
          src={item.image_url}
          // The name is right under the photo (and the whole card is one
          // button), so the photo itself stays quiet for screen readers.
          alt=""
          sizes={sizes}
          priority={priority}
          className={`aspect-[4/3] w-full transition-transform duration-500 ${soldOut ? "opacity-60 grayscale" : "group-hover:scale-[1.04]"}`}
        />
        {soldOut && (
          <span className="absolute inset-x-0 bottom-0 bg-ink/80 py-1.5 text-center text-[12px] font-extrabold uppercase tracking-[0.12em] text-white">Sold out today</span>
        )}
        {!soldOut && <DietaryBadges tags={item.dietary_tags} className="absolute bottom-2.5 left-2.5" />}
        {!!badge && !soldOut && (
          <span className="absolute left-0 top-3 rounded-r-md bg-gold px-3 py-1 text-[11px] font-extrabold uppercase tracking-wide text-wine">
            {badge}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <h3 id={`${idBase}-name`} className="font-display text-[18px] font-extrabold uppercase leading-tight tracking-[0.02em] text-ink sm:text-[20px]">
          {item.name}
        </h3>
        {!!description && (
          <p id={`${idBase}-desc`} className="mt-1.5 line-clamp-2 text-[12px] leading-[18px] text-stone-500 sm:text-[13px] sm:leading-5">
            {description}
          </p>
        )}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-4">
          <span id={`${idBase}-price`} className={`text-[16px] font-extrabold tabular-nums sm:text-[17px] ${soldOut ? "text-stone-400" : "text-ink"}`}>
            {money(item.base_price)}
          </span>
          {soldOut ? (
            <span id={`${idBase}-cta`} className="rounded-lg bg-stone-100 px-3.5 py-2 text-[13px] font-extrabold uppercase tracking-wide text-stone-500 sm:px-4">
              Sold out
            </span>
          ) : cta ?? (
            <span id={`${idBase}-cta`} className="rounded-lg bg-brand px-3.5 py-2 text-[13px] font-extrabold uppercase tracking-wide text-white transition-colors group-hover:bg-brand-dark sm:px-4">
              <span className="sm:hidden">Add</span>
              <span className="hidden sm:inline">Add to Order</span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
