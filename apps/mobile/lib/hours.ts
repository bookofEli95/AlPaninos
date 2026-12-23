export type DayHours = { open: string; close: string } | null;
// Next to the weekdays, a store's hours can hold dates with their own hours
// (Christmas Day closed) and a pause on online orders, both set on the
// store screen (the store_controls migration, which holds every order to
// them too).
export type SpecialDay = { closed?: boolean; open?: string; close?: string; note?: string };
export type WeekHours = Partial<
  Record<'sunday' | 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday', DayHours>
> & {
  // By date, "2026-12-25".
  special?: Record<string, SpecialDay>;
  paused_until?: string;
};

const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;

function formatTime(time24: string): string {
  const [hStr, mStr] = time24.split(':');
  let h = parseInt(hStr, 10);
  const suffix = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return mStr === '00' ? `${h}${suffix}` : `${h}:${mStr}${suffix}`;
}

const pad = (n: number) => String(n).padStart(2, '0');
const dateKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const shortDate = (date: Date) => date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });

// The store's hours on a day: that date's own, if it has them, otherwise
// the weekday's. null = closed.
export function hoursForDate(hours: WeekHours, date: Date): DayHours {
  const special = hours.special?.[dateKey(date)];
  if (special) return special.closed || !special.open || !special.close ? null : { open: special.open, close: special.close };
  return hours[DAY_NAMES[date.getDay()]] ?? null;
}

// When online orders start again, while they're paused; otherwise null.
export function pausedUntil(hours: WeekHours | null | undefined, now: Date = new Date()): Date | null {
  const until = hours?.paused_until ? new Date(hours.paused_until) : null;
  return until && until > now ? until : null;
}

// The coming days with their own hours: "Fri, Dec 25", "Closed",
// "Christmas Day".
export function specialDays(
  hours: WeekHours | null | undefined,
  now: Date = new Date(),
  withinDays = 21
): { key: string; day: string; time: string; note: string | null }[] {
  if (!hours?.special) return [];
  const from = dateKey(now);
  const to = dateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + withinDays));
  return Object.keys(hours.special)
    .filter((key) => key >= from && key <= to)
    .sort()
    .map((key) => {
      const [y, m, d] = key.split('-').map(Number);
      const date = new Date(y, m - 1, d);
      const h = hoursForDate(hours, date);
      return {
        key,
        day: shortDate(date),
        time: h ? `${formatTime(h.open)} - ${formatTime(h.close)}` : 'Closed',
        note: hours.special?.[key]?.note?.trim() || null,
      };
    });
}

export function getTodayHoursLabel(hours: WeekHours | null | undefined): string {
  if (!hours) return '';
  const today = hoursForDate(hours, new Date());
  if (!today) return 'Closed today';
  return `${formatTime(today.open)} - ${formatTime(today.close)}`;
}

export function isOpenNow(hours: WeekHours | null | undefined): boolean {
  if (!hours) return false;
  const now = new Date();
  const today = hoursForDate(hours, now);
  if (!today || pausedUntil(hours, now)) return false;

  const [openH, openM] = today.open.split(':').map(Number);
  const [closeH, closeM] = today.close.split(':').map(Number);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  return nowMinutes >= openH * 60 + openM && nowMinutes < closeH * 60 + closeM;
}

const toMinutes = (time24: string) => {
  const [h, m] = time24.split(':').map(Number);
  return h * 60 + m;
};

// A store's status in words for right now: "Open until 9PM", "Opens at
// 11AM" (later today), "Opens tomorrow at 11AM", or "Opens Monday at 11AM"
// -- or, while the store's catching up, "Online orders paused until 6:30PM".
export function storeStatus(
  hours: WeekHours | null | undefined,
  now: Date = new Date()
): { open: boolean; label: string } {
  if (!hours) return { open: false, label: '' };
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const today = hoursForDate(hours, now);
  if (today) {
    if (nowMinutes >= toMinutes(today.open) && nowMinutes < toMinutes(today.close)) {
      const paused = pausedUntil(hours, now);
      if (paused) {
        return { open: false, label: `Online orders paused until ${formatTime(`${paused.getHours()}:${pad(paused.getMinutes())}`)}` };
      }
      return { open: true, label: `Open until ${formatTime(today.close)}` };
    }
    if (nowMinutes < toMinutes(today.open)) {
      return { open: false, label: `Opens at ${formatTime(today.open)}` };
    }
  }
  for (let ahead = 1; ahead <= 14; ahead++) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead);
    const day = hoursForDate(hours, date);
    if (day) {
      const dayName = DAY_NAMES[date.getDay()];
      const when = ahead === 1 ? 'tomorrow' : ahead < 7 ? dayName.charAt(0).toUpperCase() + dayName.slice(1) : shortDate(date);
      return { open: false, label: `Opens ${when} at ${formatTime(day.open)}` };
    }
  }
  return { open: false, label: 'Closed' };
}
