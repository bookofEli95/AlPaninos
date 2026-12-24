"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Car, MapPin, Store } from "lucide-react";
import { cart, useCart } from "@/lib/cart";
import { LAUNCH } from "@/lib/launch";
import { addressLookupOn } from "@/lib/places";
import AddressInput from "@/components/ordering/address-input";
import ReadyNow from "@/components/ready-now";
import type { WeekHours } from "@/lib/hours";

type StoreOption = { id: string; name: string; address: string | null; hours?: WeekHours | null };

// "Start your order" on the homepage, the way big restaurant websites do
// it: choose Pickup or Delivery first, then the store (or your address),
// then straight to the menu.
export default function OrderStart({ stores }: { stores: StoreOption[] }) {
  const router = useRouter();
  // Whatever's picked here wins; until then it's what the order already has
  // (someone coming back keeps their store, delivery and address).
  const c = useCart();
  const [pickedMode, setMode] = useState<"pickup" | "delivery" | null>(null);
  const [pickedStore, setStoreId] = useState<string | null>(null);
  const [typed, setTyped] = useState<{ address: string; checked: boolean } | null>(null);
  const [addressError, setAddressError] = useState<string | null>(null);
  const starting = useRef(false);
  const mode = pickedMode ?? c.mode;
  const storeId = pickedStore ?? (c.storeId && stores.some((s) => s.id === c.storeId) ? c.storeId : stores[0]?.id ?? "");
  const address = typed?.address ?? c.address;
  const addressChecked = typed ? typed.checked : !!c.addressChecked;

  const start = async (e: React.FormEvent) => {
    e.preventDefault();
    if (starting.current) return;
    const params = new URLSearchParams({ store: storeId, mode });
    if (mode === "delivery" && address.trim()) {
      // A typed address has to be one Google knows (picked from the list).
      starting.current = true;
      const mustPick = !addressChecked && (await addressLookupOn());
      starting.current = false;
      if (mustPick) {
        setAddressError("Choose your address from the list as you type.");
        document.getElementById("start-address")?.focus();
        return;
      }
      cart.setAddress(address.trim(), addressChecked);
      params.set("address", address.trim());
    }
    router.push(`/menu?${params.toString()}`);
  };

  return (
    <form onSubmit={start} className="rounded-xl bg-white text-ink shadow-2xl shadow-black/30">
      <div className={`grid overflow-hidden rounded-t-xl ${LAUNCH.delivery ? "grid-cols-2" : "grid-cols-1"}`} role="tablist" aria-label="How do you want it?">
        {(
          [
            { key: "pickup", label: "Pickup", Icon: Store },
            { key: "delivery", label: "Delivery", Icon: Car },
          ] as const
        )
          // Pickup only while delivery is switched off (lib/launch.ts).
          .filter(({ key }) => key === "pickup" || LAUNCH.delivery)
          .map(({ key, label, Icon }) => {
          const on = mode === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setMode(key)}
              className={`flex items-center justify-center gap-2 border-b-[3px] py-4 text-[15px] font-extrabold uppercase tracking-wide transition-colors ${
                on ? "border-brand bg-white text-brand" : "border-stone-200 bg-stone-50 text-stone-500 hover:text-ink"
              }`}
            >
              <Icon className="size-[18px]" aria-hidden />
              {label}
            </button>
          );
        })}
      </div>

      <div className="space-y-3 p-5">
        {stores.length === 1 ? (
          <p className="flex items-start gap-2.5">
            <MapPin className="mt-0.5 size-5 shrink-0 text-brand" aria-hidden />
            <span>
              <span className="block text-[16px] font-bold leading-snug text-ink">{stores[0].name}</span>
              {stores[0].address && <span className="block text-[14px] text-stone-500">{stores[0].address}</span>}
            </span>
          </p>
        ) : (
          <label className="block">
            <span className="text-xs font-bold uppercase tracking-wide text-stone-500">
              {mode === "pickup" ? "Pick up from" : "Deliver from"}
            </span>
            <select
              value={storeId}
              onChange={(e) => setStoreId(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-3 text-[15px] font-semibold outline-none focus:border-brand focus:ring-4 focus:ring-brand/10"
            >
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.address ? ` · ${s.address.split(",")[0]}` : ""}
                </option>
              ))}
            </select>
          </label>
        )}

        {mode === "delivery" && (
          <div>
            <label htmlFor="start-address" className="text-xs font-bold uppercase tracking-wide text-stone-500">
              Delivery address
            </label>
            <div className="mt-1.5">
              <AddressInput
                id="start-address"
                icon
                value={address}
                checked={addressChecked}
                onType={(text) => {
                  setTyped({ address: text, checked: false });
                  setAddressError(null);
                }}
                onPick={(picked) => {
                  setTyped({ address: picked, checked: true });
                  setAddressError(null);
                }}
                error={addressError}
                className="w-full rounded-lg border border-stone-300 py-3 pr-3.5 text-[15px] outline-none focus:border-brand focus:ring-4 focus:ring-brand/10"
              />
            </div>
          </div>
        )}

        {/* Open now, and how soon a pickup's ready. */}
        {mode === "pickup" && (
          <ReadyNow key={storeId} storeId={storeId} hours={stores.find((s) => s.id === storeId)?.hours ?? null} tone="light" />
        )}

        <button
          type="submit"
          className="group flex w-full items-center justify-center gap-2 rounded-lg bg-brand py-3.5 text-[15px] font-extrabold uppercase tracking-wide text-white transition-colors hover:bg-brand-dark"
        >
          Start {mode === "pickup" ? "Pickup" : "Delivery"} Order
          <ArrowRight className="size-[18px] transition-transform group-hover:translate-x-0.5" aria-hidden />
        </button>
      </div>
    </form>
  );
}
