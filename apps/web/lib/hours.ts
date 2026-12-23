// Store hours, as the app keeps them (locations.hours): 24h local times per
// day, a missing day meaning closed. The same rules as the app's
// lib/hours.ts, but always on the stores' own clock (Ontario), so a
// visitor's time zone never changes what "Open now" means.
//
// Next to the weekdays, hours can also hold dates with their own hours
// (Christmas Day closed) and a pause on online orders, both set on the
// store screen -- see the store_controls migration, which holds every order
// to them too.
export type DayHours = { open: string; close: string } | null;
export type SpecialDay = { closed?: boolean; open?: string; close?: string; note?: string };
export type WeekHours = Partial<Record<(typeof DAY_NAMES)[number], DayHours>> & {
  // By date, "2026-12-25".
  special?: Record<string, SpecialDay>;
  paused_until?: string;
};

export const DAY_NAMES = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const;
const STORE_TIME_ZONE = "America/Toronto";

export function formatTime(time24: string): string {
  const [hStr, mStr] = time24.split(":");
  let h = parseInt(hStr, 10);
  const suffix = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return mStr === "00" ? `${h}${suffix}` : `${h}:${mStr}${suffix}`;
}

const toMinutes = (time24: string) => {
  const [h, m] = time24.split(":").map(Number);
  return h * 60 + m;
};

// The day of the week and minutes past midnight, in Ontario.
export function storeClock(now: Date = new Date()): { dayIndex: number; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: STORE_TIME_ZONE,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const dayIndex = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday").slice(0, 3));
  return { dayIndex, minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}

const dateKeyFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: STORE_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

// The date in Ontario, `ahead` days from now: "2026-12-25".
export function storeDateKey(now: Date = new Date(), ahead = 0): string {
  const parts = dateKeyFormatter.formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return new Date(Date.UTC(get("year"), get("month") - 1, get("day") + ahead)).toISOString().slice(0, 10);
}

// The store's hours on a date: that date's own, if it has them, otherwise
// the weekday's. null = closed.
export function hoursForDate(hours: WeekHours, dateKey: string): DayHours {
  const special = hours.special?.[dateKey];
  if (special) return special.closed || !special.open || !special.close ? null : { open: special.open, close: special.close };
  return hours[DAY_NAMES[new Date(`${dateKey}T12:00:00Z`).getUTCDay()]] ?? null;
}

// When online orders start again, while they're paused; otherwise null.
export function pausedUntil(hours: WeekHours | null | undefined, now: Date = new Date()): Date | null {
  const until = hours?.paused_until ? new Date(hours.paused_until) : null;
  return until && until > now ? until : null;
}

// "Fri, Dec 25" for a date.
const longDate = (dateKey: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" }).format(new Date(`${dateKey}T12:00:00Z`));

// The coming days with their own hours, for the hours lists: "Fri, Dec 25",
// "Closed", "Christmas Day".
export function specialDays(hours: WeekHours | null | undefined, now: Date = new Date(), withinDays = 21): { key: string; day: string; time: string; note: string | null }[] {
  if (!hours?.special) return [];
  const from = storeDateKey(now);
  const to = storeDateKey(now, withinDays);
  return Object.keys(hours.special)
    .filter((key) => key >= from && key <= to)
    .sort()
    .map((key) => {
      const h = hoursForDate(hours, key);
      return { key, day: longDate(key), time: h ? `${formatTime(h.open)} - ${formatTime(h.close)}` : "Closed", note: hours.special?.[key]?.note?.trim() || null };
    });
}

// "Open until 9PM", "Opens at 11AM", "Opens tomorrow at 11AM",
// "Opens Monday at 11AM" -- or, while the store's catching up, "Online
// orders paused until 6:30PM".
export function storeStatus(hours: WeekHours | null | undefined, now: Date = new Date()): { open: boolean; label: string } {
  if (!hours) return { open: false, label: "" };
  const { minutes } = storeClock(now);
  const today = hoursForDate(hours, storeDateKey(now));
  if (today) {
    if (minutes >= toMinutes(today.open) && minutes < toMinutes(today.close)) {
      const paused = pausedUntil(hours, now);
      if (paused) {
        const p = storeClock(paused);
        return { open: false, label: `Online orders paused until ${formatTime(`${Math.floor(p.minutes / 60)}:${String(p.minutes % 60).padStart(2, "0")}`)}` };
      }
      return { open: true, label: `Open until ${formatTime(today.close)}` };
    }
    if (minutes < toMinutes(today.open)) {
      return { open: false, label: `Opens at ${formatTime(today.open)}` };
    }
  }
  for (let ahead = 1; ahead <= 14; ahead++) {
    const key = storeDateKey(now, ahead);
    const day = hoursForDate(hours, key);
    if (day) {
      const dayName = DAY_NAMES[new Date(`${key}T12:00:00Z`).getUTCDay()];
      const when = ahead === 1 ? "tomorrow" : ahead < 7 ? dayName.charAt(0).toUpperCase() + dayName.slice(1) : longDate(key);
      return { open: false, label: `Opens ${when} at ${formatTime(day.open)}` };
    }
  }
  return { open: false, label: "Closed" };
}

// The week, Monday first, with runs of identical hours merged:
// "Mon - Tue  11AM - 4PM".
export function weekSummary(hours: WeekHours | null | undefined): { days: string; time: string }[] {
  if (!hours) return [];
  const order = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
  const short = (d: string) => d.charAt(0).toUpperCase() + d.slice(1, 3);
  const rows: { first: string; last: string; time: string }[] = [];
  for (const day of order) {
    const h = hours[day];
    const time = h ? `${formatTime(h.open)} - ${formatTime(h.close)}` : "Closed";
    const prev = rows[rows.length - 1];
    if (prev && prev.time === time) prev.last = day;
    else rows.push({ first: day, last: day, time });
  }
  return rows.map((r) => ({ days: r.first === r.last ? short(r.first) : `${short(r.first)} - ${short(r.last)}`, time: r.time }));
}
