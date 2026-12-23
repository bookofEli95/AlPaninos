"use client";

import { useCallback, useEffect, useState } from "react";
import { BellRing, CalendarDays, Check, Clock, Loader2, PauseCircle, PlayCircle, X } from "lucide-react";
import { browserSupabase } from "@/lib/browser-supabase";
import { formatTime, hoursForDate, pausedUntil, specialDays, storeClock, storeDateKey, type WeekHours } from "@/lib/hours";
import { clockTime } from "@/lib/ordering/timing";
import { nextHolidays } from "@/lib/staff/holidays";

type Alerts = { emails: string[]; unseen_minutes: number | null; store_email: string | null };
type DayKind = "closed" | "hours" | "normal";

const pad = (n: number) => String(n).padStart(2, "0");
const hhmm = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
const HALF_HOURS = Array.from({ length: 36 }, (_, i) => hhmm(6 * 60 + i * 30)); // 6 AM to 11:30 PM
const dayName = (key: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" }).format(new Date(`${key}T12:00:00Z`));

const selectClass = "rounded-xl border border-stone-300 bg-white px-3 py-3 text-[15px] font-semibold outline-none focus:border-brand focus:ring-4 focus:ring-brand/10";
const plainButton = "rounded-xl bg-white px-4 py-3 text-[15px] font-bold text-ink ring-1 ring-stone-300 hover:ring-stone-500 disabled:opacity-50";
const strongButton = "flex items-center justify-center gap-2 rounded-xl bg-brand px-5 py-3 text-[15px] font-extrabold text-white hover:bg-brand-dark disabled:opacity-50";

// "Hours & pause" on the store screen: pause online orders while the
// kitchen catches up, close early today, set holidays and other days with
// their own hours, and who's told when an order's been missed. The website
// and app follow right away, and the database holds every order to it (the
// store_controls and order_watch migrations).
export default function StoreControls({ storeId }: { storeId: string }) {
  const [open, setOpen] = useState(false);
  const [hours, setHours] = useState<WeekHours | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const [closeAt, setCloseAt] = useState("");
  // The day being added.
  const [date, setDate] = useState("");
  const [kind, setKind] = useState<"closed" | "hours">("closed");
  const [from, setFrom] = useState("11:00");
  const [to, setTo] = useState("15:00");
  const [note, setNote] = useState("");
  // Alerts.
  const [alerts, setAlerts] = useState<Alerts | null>(null);
  const [emails, setEmails] = useState("");
  const [minutes, setMinutes] = useState("5");

  const load = useCallback(async () => {
    const { data } = await browserSupabase().from("locations").select("hours").eq("id", storeId).maybeSingle();
    if (data) setHours((data as { hours: WeekHours | null }).hours);
    setNow(new Date());
  }, [storeId]);
  useEffect(() => {
    queueMicrotask(load);
    const timer = setInterval(load, 30_000);
    return () => clearInterval(timer);
  }, [load]);

  const openPanel = async () => {
    setProblem(null);
    setNotice(null);
    setConfirmClose(false);
    setOpen(true);
    void load();
    const { data } = await browserSupabase().rpc("get_store_alerts", { p_location: storeId });
    if (data) {
      const a = data as Alerts;
      setAlerts(a);
      setEmails(a.emails.join(", "));
      setMinutes(a.unseen_minutes ? String(a.unseen_minutes) : "off");
    }
  };

  // Every change: one at a time, with what went wrong if it didn't save.
  const change = async (key: string, fn: () => Promise<{ error: { message: string } | null }>) => {
    setBusy(key);
    setProblem(null);
    setNotice(null);
    const { error } = await fn();
    if (error) setProblem(error.message);
    setNow(new Date());
    setBusy(null);
    return !error;
  };
  const pause = (mins: number) =>
    change(`pause-${mins}`, async () => {
      const { data, error } = await browserSupabase().rpc("set_store_pause", { p_location: storeId, p_minutes: mins });
      if (!error) setHours(data as WeekHours);
      return { error };
    });
  const setDay = (key: string, day: string, dayKind: DayKind, open?: string, close?: string, dayNote?: string) =>
    change(key, async () => {
      const { data, error } = await browserSupabase().rpc("set_store_day", {
        p_location: storeId,
        p_date: day,
        p_kind: dayKind,
        p_open: open ?? null,
        p_close: close ?? null,
        p_note: dayNote ?? null,
      });
      if (!error) {
        const result = data as { hours: WeekHours; booked: number };
        setHours(result.hours);
        if (result.booked > 0)
          setNotice(
            `${result.booked} order${result.booked === 1 ? " is" : "s are"} already booked for ${day === storeDateKey() ? "later today" : dayName(day)}, when you won't be open. Please call ${result.booked === 1 ? "that customer" : "those customers"}.`
          );
      }
      return { error };
    });

  const today = storeDateKey(now);
  const nowMinutes = storeClock(now).minutes;
  const paused = pausedUntil(hours, now);
  const todayHours = hours ? hoursForDate(hours, today) : null;
  const todaySpecial = hours?.special?.[today];
  const isOpen = !!todayHours && hhmm(nowMinutes) >= todayHours.open && hhmm(nowMinutes) < todayHours.close;
  const days = specialDays(hours, now, 400);
  const holidays = nextHolidays(today).filter((h) => !hours?.special?.[h.key]);
  // The times today can close at: later than now, and than opening.
  const closeTimes = HALF_HOURS.filter((t) => t > hhmm(nowMinutes) && (!todayHours || t > todayHours.open));

  const closeNow = async () => {
    const t = hhmm(nowMinutes);
    const opened = todayHours?.open ?? "00:00";
    const ok = t > opened ? await setDay("close-now", today, "hours", opened, t, "Closed early") : await setDay("close-now", today, "closed");
    if (ok) setConfirmClose(false);
  };
  const addDay = async () => {
    if (!date) return setProblem("Choose the date first.");
    if (await setDay("add-day", date, kind, kind === "hours" ? from : undefined, kind === "hours" ? to : undefined, note)) {
      setDate("");
      setNote("");
      setKind("closed");
    }
  };
  const saveAlerts = async () => {
    const ok = await change("alerts", async () => {
      const { data, error } = await browserSupabase().rpc("set_store_alerts", {
        p_location: storeId,
        p_emails: emails.split(/[\s,;]+/).filter(Boolean),
        p_unseen_minutes: minutes === "off" ? null : Number(minutes),
      });
      if (!error) setAlerts(data as Alerts);
      return { error };
    });
    if (ok) setNotice("Alerts saved.");
  };

  const label = paused ? `Paused until ${clockTime(paused.toISOString())}` : todaySpecial && !isOpen ? "Closed today" : "Hours & pause";
  const spinner = <Loader2 className="size-4 animate-spin" aria-hidden />;
  const card = "rounded-2xl bg-white p-5 ring-1 ring-stone-200";
  const heading = "flex items-center gap-2 font-display text-xl font-extrabold text-ink";

  return (
    <>
      <button
        type="button"
        onClick={openPanel}
        className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-[13px] font-bold ring-1 ${
          paused ? "bg-gold text-ink ring-gold" : todaySpecial && !isOpen ? "bg-red-600 ring-red-600 hover:bg-red-700" : "ring-white/25 hover:bg-white/10"
        }`}
      >
        {paused ? <PauseCircle className="size-4" aria-hidden /> : <Clock className="size-4" aria-hidden />}
        {label}
      </button>

      {open && (
        <div className="fixed inset-0 z-30 overflow-y-auto bg-cream-deep text-ink" role="dialog" aria-modal="true" aria-label="Hours and pause">
          <div className="sticky top-0 z-10 flex items-center gap-3 bg-ink px-4 py-3 text-white">
            <div className="min-w-0">
              <p className="font-display text-xl font-extrabold">Hours &amp; pause</p>
              <p className="text-[13px] text-stone-300">The website and app follow right away.</p>
            </div>
            <button type="button" onClick={() => setOpen(false)} className="ml-auto flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-[14px] font-extrabold text-ink">
              <X className="size-4" aria-hidden />
              Done
            </button>
          </div>

          <div className="mx-auto max-w-3xl space-y-4 p-4 pb-28">
            {problem && (
              <p className="rounded-lg bg-red-100 px-4 py-3 text-[15px] font-semibold text-red-900" role="alert">
                {problem}
              </p>
            )}
            {notice && (
              <p className="rounded-lg bg-amber-100 px-4 py-3 text-[15px] font-semibold text-amber-950" role="status">
                {notice}
              </p>
            )}
            {!hours ? (
              <Loader2 className="mx-auto my-16 size-8 animate-spin text-brand" aria-label="Loading the hours" />
            ) : (
              <>
                {/* ---- Pause ---- */}
                <section className={card} aria-label="Pause online orders">
                  <h2 className={heading}>
                    <PauseCircle className="size-5 text-brand" aria-hidden />
                    Pause online orders
                  </h2>
                  {paused ? (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-100 p-4">
                      <p className="text-[16px] font-bold text-amber-950">Paused until {clockTime(paused.toISOString())}. Orders start again on their own.</p>
                      <button type="button" disabled={busy !== null} onClick={() => pause(0)} className="flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-[15px] font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50">
                        {busy === "pause-0" ? spinner : <PlayCircle className="size-5" aria-hidden />}
                        Take Orders Now
                      </button>
                    </div>
                  ) : (
                    <p className="mt-1 text-[15px] text-stone-600">When the kitchen needs to catch up. Customers can still order for after the pause.</p>
                  )}
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {[15, 30, 60, 120].map((m) => (
                      <button key={m} type="button" disabled={busy !== null} onClick={() => pause(m)} className={plainButton}>
                        {busy === `pause-${m}` ? <Loader2 className="mx-auto size-5 animate-spin" aria-label="Saving" /> : m < 60 ? `${m} minutes` : m === 60 ? "1 hour" : "2 hours"}
                      </button>
                    ))}
                  </div>
                </section>

                {/* ---- Today ---- */}
                <section className={card} aria-label="Today">
                  <h2 className={heading}>
                    <Clock className="size-5 text-brand" aria-hidden />
                    Today
                  </h2>
                  <p className="mt-1 text-[16px] font-semibold text-ink">
                    {todayHours ? `${formatTime(todayHours.open)} to ${formatTime(todayHours.close)}` : "Closed"}
                    {todaySpecial && <span className="font-normal text-stone-500"> (changed for today{todaySpecial.note ? `: ${todaySpecial.note}` : ""})</span>}
                  </p>
                  {confirmClose ? (
                    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-red-50 p-4 ring-1 ring-red-200">
                      <p className="min-w-[14rem] flex-1 text-[15px] font-semibold text-ink">Stop online orders for the rest of today? Orders already in stay on the board.</p>
                      <button type="button" onClick={() => setConfirmClose(false)} className={plainButton}>
                        Keep Open
                      </button>
                      <button type="button" disabled={busy !== null} onClick={closeNow} className="flex items-center gap-2 rounded-xl bg-red-600 px-5 py-3 text-[15px] font-extrabold text-white hover:bg-red-700 disabled:opacity-50">
                        {busy === "close-now" && spinner}
                        Close Now
                      </button>
                    </div>
                  ) : (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {todayHours && hhmm(nowMinutes) < todayHours.close && (
                        <>
                          <button type="button" onClick={() => setConfirmClose(true)} className={plainButton}>
                            Close now
                          </button>
                          {closeTimes.length > 0 && (
                            <span className="flex items-center gap-2">
                              <select aria-label="Closing time today" value={closeAt} onChange={(e) => setCloseAt(e.target.value)} className={selectClass}>
                                <option value="">Close at...</option>
                                {closeTimes.map((t) => (
                                  <option key={t} value={t}>
                                    {formatTime(t)}
                                  </option>
                                ))}
                              </select>
                              {closeAt && (
                                <button
                                  type="button"
                                  disabled={busy !== null}
                                  onClick={async () => (await setDay("close-at", today, "hours", todayHours.open, closeAt)) && setCloseAt("")}
                                  className={strongButton}
                                >
                                  {busy === "close-at" ? spinner : <Check className="size-4" aria-hidden />}
                                  Save
                                </button>
                              )}
                            </span>
                          )}
                        </>
                      )}
                      {todaySpecial && (
                        <button type="button" disabled={busy !== null} onClick={() => setDay("normal-today", today, "normal")} className={plainButton}>
                          {busy === "normal-today" ? <Loader2 className="size-5 animate-spin" aria-label="Saving" /> : "Back to normal hours"}
                        </button>
                      )}
                    </div>
                  )}
                </section>

                {/* ---- Holidays ---- */}
                <section className={card} aria-label="Holidays and other days">
                  <h2 className={heading}>
                    <CalendarDays className="size-5 text-brand" aria-hidden />
                    Holidays &amp; other days
                  </h2>
                  <p className="mt-1 text-[15px] text-stone-600">Closed, or open different hours. It shows on the website, and nobody can order or book catering for when you&apos;re closed.</p>
                  {days.length > 0 && (
                    <ul className="mt-3 divide-y divide-stone-200 rounded-xl ring-1 ring-stone-200">
                      {days.map((d) => (
                        <li key={d.key} className="flex items-center justify-between gap-3 px-4 py-3">
                          <span>
                            <span className="block text-[16px] font-bold text-ink">
                              {d.day}: {d.time}
                            </span>
                            {d.note && <span className="block text-[14px] text-stone-500">{d.note}</span>}
                          </span>
                          <button type="button" disabled={busy !== null} onClick={() => setDay(`remove-${d.key}`, d.key, "normal")} className="rounded-lg px-3 py-2 text-[14px] font-bold text-red-700 ring-1 ring-red-200 hover:bg-red-50 disabled:opacity-50" aria-label={`Remove ${d.day}`}>
                            {busy === `remove-${d.key}` ? spinner : "Remove"}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  {holidays.length > 0 && (
                    <div className="mt-4 flex flex-wrap gap-2" aria-label="Coming holidays">
                      {holidays.map((h) => (
                        <button
                          key={h.key}
                          type="button"
                          onClick={() => {
                            setDate(h.key);
                            setNote(h.name);
                          }}
                          aria-pressed={date === h.key}
                          className={`rounded-full px-3.5 py-2 text-[14px] font-bold ring-1 ${date === h.key ? "bg-ink text-white ring-ink" : "bg-white text-ink ring-stone-300 hover:ring-stone-500"}`}
                        >
                          {h.name} <span className="font-normal opacity-70">{dayName(h.key).replace(/^\S+ /, "")}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="mt-4 flex flex-wrap items-end gap-3">
                    <label className="block">
                      <span className="block pb-1 text-[13px] font-bold text-stone-600">Date</span>
                      <input type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} className={selectClass} />
                    </label>
                    <div className="flex rounded-xl bg-stone-100 p-1 ring-1 ring-stone-200" role="group" aria-label="Closed or different hours">
                      {(["closed", "hours"] as const).map((k) => (
                        <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={`rounded-lg px-4 py-2 text-[15px] font-extrabold ${kind === k ? "bg-ink text-white" : "text-stone-600"}`}>
                          {k === "closed" ? "Closed" : "Different hours"}
                        </button>
                      ))}
                    </div>
                    {kind === "hours" && (
                      <span className="flex items-center gap-2">
                        <select aria-label="Opens" value={from} onChange={(e) => setFrom(e.target.value)} className={selectClass}>
                          {HALF_HOURS.map((t) => (
                            <option key={t} value={t}>
                              {formatTime(t)}
                            </option>
                          ))}
                        </select>
                        to
                        <select aria-label="Closes" value={to} onChange={(e) => setTo(e.target.value)} className={selectClass}>
                          {HALF_HOURS.map((t) => (
                            <option key={t} value={t}>
                              {formatTime(t)}
                            </option>
                          ))}
                        </select>
                      </span>
                    )}
                    <label className="block min-w-[11rem] flex-1">
                      <span className="block pb-1 text-[13px] font-bold text-stone-600">What for (customers see this)</span>
                      <input value={note} maxLength={60} onChange={(e) => setNote(e.target.value)} placeholder="Optional" className={`${selectClass} w-full`} />
                    </label>
                    <button type="button" disabled={busy !== null || !date} onClick={addDay} className={strongButton}>
                      {busy === "add-day" ? spinner : <Check className="size-4" aria-hidden />}
                      Save Day
                    </button>
                  </div>
                </section>

                {/* ---- Alerts ---- */}
                {alerts && (
                  <section className={card} aria-label="Missed order alerts">
                    <h2 className={heading}>
                      <BellRing className="size-5 text-brand" aria-hidden />
                      Missed order alerts
                    </h2>
                    <p className="mt-1 text-[15px] text-stone-600">
                      If nobody taps a new order here, or it can&apos;t reach Clover, we email these people and notify staff who have the app.
                    </p>
                    <div className="mt-3 flex flex-wrap items-end gap-3">
                      <label className="block min-w-[14rem] flex-1">
                        <span className="block pb-1 text-[13px] font-bold text-stone-600">Email addresses (separate with commas)</span>
                        <input value={emails} inputMode="email" autoCapitalize="none" onChange={(e) => setEmails(e.target.value)} placeholder={alerts.store_email ?? "manager@example.com"} className={`${selectClass} w-full`} />
                      </label>
                      <label className="block">
                        <span className="block pb-1 text-[13px] font-bold text-stone-600">If not tapped after</span>
                        <select value={minutes} onChange={(e) => setMinutes(e.target.value)} className={selectClass}>
                          {["3", "5", "10", "15", "30"].concat(["off", "3", "5", "10", "15", "30"].includes(minutes) ? [] : [minutes]).map((m) => (
                            <option key={m} value={m}>
                              {m} minutes
                            </option>
                          ))}
                          <option value="off">Don&apos;t alert</option>
                        </select>
                      </label>
                      <button type="button" disabled={busy !== null} onClick={saveAlerts} className={strongButton}>
                        {busy === "alerts" ? spinner : <Check className="size-4" aria-hidden />}
                        Save Alerts
                      </button>
                    </div>
                  </section>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
