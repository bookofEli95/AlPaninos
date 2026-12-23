// Ontario's holidays (and the evenings before), to suggest on the store
// screen when setting days with their own hours.

const key = (year: number, month: number, day: number) => new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);

// The nth Monday of a month.
const nthMonday = (year: number, month: number, n: number) => {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  return key(year, month, 1 + ((8 - first) % 7) + (n - 1) * 7);
};

// Easter Sunday (the Gregorian calendar's rule).
function easter(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return new Date(Date.UTC(year, Math.floor(n / 31) - 1, (n % 31) + 1));
}

function holidays(year: number): { key: string; name: string }[] {
  const sunday = easter(year);
  const may24 = new Date(Date.UTC(year, 4, 24));
  return [
    { key: key(year, 1, 1), name: "New Year's Day" },
    { key: nthMonday(year, 2, 3), name: "Family Day" },
    { key: new Date(sunday.getTime() - 2 * 86400000).toISOString().slice(0, 10), name: "Good Friday" },
    { key: sunday.toISOString().slice(0, 10), name: "Easter Sunday" },
    // The last Monday before May 25.
    { key: key(year, 5, 24 - ((may24.getUTCDay() + 6) % 7)), name: "Victoria Day" },
    { key: key(year, 7, 1), name: "Canada Day" },
    { key: nthMonday(year, 8, 1), name: "Civic Holiday" },
    { key: nthMonday(year, 9, 1), name: "Labour Day" },
    { key: nthMonday(year, 10, 2), name: "Thanksgiving" },
    { key: key(year, 12, 24), name: "Christmas Eve" },
    { key: key(year, 12, 25), name: "Christmas Day" },
    { key: key(year, 12, 26), name: "Boxing Day" },
    { key: key(year, 12, 31), name: "New Year's Eve" },
  ];
}

// The next few from a date on ("2026-12-23").
export function nextHolidays(from: string, count = 5): { key: string; name: string }[] {
  const year = Number(from.slice(0, 4));
  return [...holidays(year), ...holidays(year + 1)].filter((h) => h.key >= from).slice(0, count);
}
