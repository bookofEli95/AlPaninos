"use client";

import { useEffect, useState } from "react";
import { browserSupabase } from "@/lib/browser-supabase";
import { storeStatus, type WeekHours } from "@/lib/hours";
import { useLiveHours } from "@/lib/live-hours";
import { canOrderAsap, estimateReadyMinutes } from "@/lib/ordering/timing";

// Right on the order button: "Open now · ready in about 20 min" -- the
// same estimate checkout gives (a pickup of one item, plus the store's
// rush right now) -- or, when an order can't be made now, when it opens
// and that they can order ahead. Worked out in the visitor's browser (on
// Ontario time), so a page built earlier never shows a stale "Open now";
// nothing shows until it's known.
export default function ReadyNow({ storeId, hours: fromPage, tone = "dark" }: { storeId: string; hours: WeekHours | null; tone?: "dark" | "light" | "brand" }) {
  const hours = useLiveHours(storeId, fromPage);
  const [now, setNow] = useState<Date | null>(null);
  const [rush, setRush] = useState(0);

  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const timer = setInterval(tick, 60_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      browserSupabase()
        .rpc("get_store_rush", { p_location_id: storeId })
        .then(({ data }) => !cancelled && setRush(Number(data?.extra_minutes ?? 0)));
    load();
    const timer = setInterval(load, 180_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [storeId]);

  if (!now || !hours) return <span className="block h-5" aria-hidden />;
  const asap = canOrderAsap(hours, "pickup", 1, rush, now);
  const status = storeStatus(hours, now);
  const text = asap ? `Open now · ready in about ${estimateReadyMinutes("pickup", 1, rush)} min` : status.label ? `${status.label} · order ahead` : "";
  if (!text) return <span className="block h-5" aria-hidden />;
  const colour = {
    dark: asap ? "text-emerald-300" : "text-stone-300",
    brand: "text-white",
    light: asap ? "text-emerald-700" : "text-stone-500",
  }[tone];
  return (
    <span className={`flex items-center gap-1.5 text-[13px] font-semibold ${colour}`}>
      <span className="relative flex size-2 shrink-0" aria-hidden>
        {asap && <span className="absolute inset-0 rounded-full bg-emerald-400 motion-safe:animate-ping" />}
        <span className={`relative size-2 rounded-full ${asap ? "bg-emerald-400" : "bg-stone-400"}`} />
      </span>
      {text}
    </span>
  );
}
