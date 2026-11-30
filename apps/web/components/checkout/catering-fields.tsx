"use client";

import type { ReactNode } from "react";
import { Download } from "lucide-react";
import type { CateringDay } from "@/lib/ordering/catering";
import type { PayMethod } from "@/lib/payments";

// Pieces of the catering form, laid out like the store's own paper-style
// form: a label over each box, one under the other.

export const fieldLabel = "block text-[13px] font-extrabold font-accent uppercase tracking-[0.08em] text-stone-600";
export const fieldBox =
  "mt-1.5 w-full rounded-lg border border-stone-300 bg-cream/40 px-3.5 py-3 text-[15px] text-ink outline-none transition placeholder:text-stone-400 focus:border-brand focus:bg-white focus:ring-4 focus:ring-brand/10";

export function Field({ label, htmlFor, id, note, children }: { label: string; htmlFor?: string; id?: string; note?: ReactNode; children: ReactNode }) {
  return (
    <div id={id} className="scroll-mt-28">
      <label htmlFor={htmlFor} className={fieldLabel}>
        {label}
      </label>
      {children}
      {note && <p className="mt-1.5 text-[13px] text-stone-500">{note}</p>}
    </div>
  );
}

// "Download catering package here": the store's own package file.
export function DownloadPackage({ href }: { href: string }) {
  return (
    <div className="flex justify-center px-5 pt-7 sm:px-8">
      <a
        href={href}
        download
        className="inline-flex items-center gap-2.5 rounded-full bg-brand px-7 py-3.5 text-[15px] font-extrabold uppercase tracking-wide text-white shadow-lg shadow-brand/25 transition-colors hover:bg-brand-dark"
      >
        <Download className="size-5" aria-hidden />
        Download catering package here
      </a>
    </div>
  );
}

// Date of the event, then the time on that day (catering is ordered by
// 6 PM the day before; closed days can't be picked).
export function EventDateTime({
  days,
  slot,
  onChange,
  mode,
}: {
  days: CateringDay[];
  slot: Date | null;
  onChange: (slot: Date | null) => void;
  mode: "pickup" | "delivery";
}) {
  const day = days.find((d) => d.slots.some((s) => s.time.getTime() === slot?.getTime())) ?? null;
  return (
    <>
      <Field label="Date of event" htmlFor="event-date" id="when" note="Catering is ordered by 6 PM the day before.">
        <select
          id="event-date"
          value={day?.key ?? ""}
          onChange={(e) => {
            const next = days.find((d) => d.key === e.target.value);
            // The same time on the new day when it's open then; otherwise
            // a little after opening.
            const sameTime = next?.slots.find((s) => slot && s.label === day?.slots.find((x) => x.time.getTime() === slot.getTime())?.label);
            onChange(sameTime?.time ?? next?.slots[Math.min(2, (next?.slots.length ?? 1) - 1)]?.time ?? null);
          }}
          className={fieldBox}
        >
          <option value="" disabled>
            Choose a date
          </option>
          {days.map((d) => (
            <option key={d.key} value={d.key} disabled={d.closed}>
              {d.label}
              {d.closed ? " (closed)" : ""}
            </option>
          ))}
        </select>
      </Field>
      <Field label={mode === "delivery" ? "Delivery time" : "Pickup time"} htmlFor="event-time" note={day?.hoursLabel ? `Open ${day.hoursLabel} that day.` : undefined}>
        <select
          id="event-time"
          value={slot?.toISOString() ?? ""}
          disabled={!day}
          onChange={(e) => onChange(new Date(e.target.value))}
          className={`${fieldBox} disabled:opacity-60`}
        >
          {!day && <option value="">Choose the date first</option>}
          {day?.slots.map((s) => (
            <option key={s.time.toISOString()} value={s.time.toISOString()}>
              {s.label}
            </option>
          ))}
        </select>
      </Field>
    </>
  );
}

// How it's paid, as one drop-down (catering without card payments).
export function PaySelect({ methods, method, onChange, mode }: { methods: PayMethod[]; method: PayMethod; onChange: (m: PayMethod) => void; mode: "pickup" | "delivery" }) {
  const label: Record<PayMethod, string> = {
    online: "Pay now by card",
    in_store: mode === "delivery" ? "Pay when it's delivered" : "Pay at pickup",
    invoice: "Invoice (we email it after we confirm by phone)",
  };
  return (
    <Field label="How would you like to pay?" htmlFor="pay-method" id="payment">
      <select id="pay-method" value={method} onChange={(e) => onChange(e.target.value as PayMethod)} className={fieldBox}>
        {methods.map((m) => (
          <option key={m} value={m}>
            {label[m]}
          </option>
        ))}
      </select>
    </Field>
  );
}
