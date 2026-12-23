import { CalendarDays } from "lucide-react";
import { specialDays, type WeekHours } from "@/lib/hours";

// Under a store's weekly hours: the coming days that are different
// ("Fri, Dec 25  Closed · Christmas Day"), set on the store screen. Nothing
// when there are none.
export default function SpecialHours({ hours }: { hours: WeekHours | null }) {
  const days = specialDays(hours);
  if (!days.length) return null;
  return (
    <div className="col-span-2 mt-1.5 border-t border-stone-300 pt-3">
      <dt className="flex items-center gap-1.5 text-[12px] font-extrabold uppercase tracking-[0.1em] text-brand">
        <CalendarDays className="size-3.5" aria-hidden />
        Special hours
      </dt>
      {days.map((d) => (
        <dd key={d.key} className="mt-1.5">
          <span className="flex justify-between gap-5">
            <span className="font-semibold text-ink">{d.day}</span>
            <span className="tabular-nums text-stone-600">{d.time}</span>
          </span>
          {d.note && <span className="block text-[13px] text-stone-500">{d.note}</span>}
        </dd>
      ))}
    </div>
  );
}
