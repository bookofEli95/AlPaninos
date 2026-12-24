import { Flame, Info, Leaf } from "lucide-react";
import { BADGE_STYLE, DIETARY_DISCLAIMER, DIETARY_LABELS, badgeTags, type BadgeTag } from "@/lib/dietary";

// The dietary badges and labels (lib/dietary.ts), as the app shows them:
// a leaf (vegetarian), "GF" (gluten-free) and a flame (spicy).

function BadgeIcon({ tag, className }: { tag: BadgeTag; className?: string }) {
  if (tag === "vegetarian") return <Leaf className={className} aria-hidden strokeWidth={2.5} />;
  if (tag === "spicy") return <Flame className={className} aria-hidden strokeWidth={2.5} />;
  return (
    <span aria-hidden className="text-[10px] font-black leading-none tracking-tight">
      GF
    </span>
  );
}

// The small round badges on a menu photo. Nothing when there are none.
export function DietaryBadges({ tags, className = "" }: { tags: string[] | null | undefined; className?: string }) {
  const shown = badgeTags(tags);
  if (shown.length === 0) return null;
  return (
    <span className={`flex gap-1 ${className}`} role="img" aria-label={shown.map((t) => DIETARY_LABELS[t]).join(", ")}>
      {shown.map((tag) => (
        <span
          key={tag}
          title={DIETARY_LABELS[tag]}
          className="flex size-6 items-center justify-center rounded-full text-white ring-2 ring-white"
          style={{ backgroundColor: BADGE_STYLE[tag].color }}
        >
          <BadgeIcon tag={tag} className="size-3.5" />
        </span>
      ))}
    </span>
  );
}

// "Vegetarian" / "Gluten-free" / "Spicy" / "Contains Nuts" chips on an
// item, in the badges' colours. Nothing when untagged.
export function DietaryChips({ tags }: { tags: string[] | null | undefined }) {
  const known = (tags || []).filter((t) => DIETARY_LABELS[t]);
  if (known.length === 0) return null;
  const ordered = [...badgeTags(known), ...known.filter((t) => !(t in BADGE_STYLE))];
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Dietary information">
      {ordered.map((tag) => {
        const badge = BADGE_STYLE[tag as BadgeTag];
        return (
          <li
            key={tag}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] font-bold ring-1"
            style={
              badge
                ? { color: badge.color, backgroundColor: `${badge.color}14`, ["--tw-ring-color" as string]: `${badge.color}55` }
                : { color: "#92400E", backgroundColor: "#FFFBEB", ["--tw-ring-color" as string]: "#FDE68A" }
            }
          >
            {badge && tag !== "gluten_free" && <BadgeIcon tag={tag as BadgeTag} className="size-3.5" />}
            {DIETARY_LABELS[tag]}
          </li>
        );
      })}
    </ul>
  );
}

// The allergy note under dietary tags and filters.
export function DietaryDisclaimer({ className = "" }: { className?: string }) {
  return (
    <p className={`flex items-start gap-1.5 text-[12.5px] leading-5 text-stone-500 ${className}`}>
      <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      {DIETARY_DISCLAIMER}
    </p>
  );
}

// The same note on an item's own page, folded away: there when it's
// needed, not between the customer and their choices.
export function AllergyNote({ className = "" }: { className?: string }) {
  return (
    <details className={`group text-[13px] text-stone-600 ${className}`}>
      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 py-0.5 font-semibold underline decoration-stone-300 underline-offset-4 hover:decoration-stone-500 [&::-webkit-details-marker]:hidden">
        <Info className="size-3.5 shrink-0" aria-hidden />
        Allergies? Read this first
      </summary>
      <p className="mt-1.5 leading-5 text-stone-500">{DIETARY_DISCLAIMER}</p>
    </details>
  );
}

// The menu's filter buttons: Vegetarian, Gluten-free, Spicy.
export function DietaryFilterButton({ tag, on, count, onToggle }: { tag: BadgeTag; on: boolean; count: number; onToggle: () => void }) {
  const color = BADGE_STYLE[tag].color;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={on}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-bold ring-1 transition-colors ${
        on ? "text-white" : "bg-white text-stone-700 ring-stone-300 hover:ring-stone-500"
      }`}
      style={on ? { backgroundColor: color, ["--tw-ring-color" as string]: color } : undefined}
    >
      <span
        className="flex size-5 items-center justify-center rounded-full"
        style={on ? { backgroundColor: "rgba(255,255,255,0.22)" } : { backgroundColor: color, color: "#fff" }}
      >
        <BadgeIcon tag={tag} className="size-3" />
      </span>
      {DIETARY_LABELS[tag]}
      <span className={`tabular-nums ${on ? "text-white/90" : "text-stone-500"}`}>{count}</span>
    </button>
  );
}
