"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Ban, Check, Loader2, Search, X } from "lucide-react";
import { browserSupabase } from "@/lib/browser-supabase";
import { isSoldOut } from "@/lib/sold-out";

type Item = {
  id: string;
  name: string;
  sold_out_until: string | null;
  is_catering: boolean | null;
  menu_categories: { name: string; sort_order: number | null } | null;
};
type Option = { id: string; name: string; group_id: string; sold_out_until: string | null };
// An add-on by name, on every item at the store that has it.
type AddOn = { key: string; name: string; items: number; soldOut: boolean };
type Change = { kind: "item"; id: string } | { kind: "option"; name: string };

const keyOf = (name: string) => name.trim().toLowerCase();

// "Sold out today" for the store screen: tap an item, or an add-on (Add
// Bacon, on every item that has it), to take it off the website and app
// for the rest of the day -- it shows as sold out, can't be ordered, and
// comes back on its own at 4 AM, or when it's tapped again. (The
// set_sold_out database function does the change; the sold_out migration.)
export default function SoldOutButton({ storeId }: { storeId: string }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Item[] | null>(null);
  const [addOns, setAddOns] = useState<AddOn[]>([]);
  const [tab, setTab] = useState<"items" | "addons">("items");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const load = useCallback(async () => {
    const supabase = browserSupabase();
    const { data: rows, error } = await supabase
      .from("menu_items")
      .select("id, name, sold_out_until, is_catering, menu_categories ( name, sort_order )")
      .eq("location_id", storeId)
      .eq("is_available", true)
      .order("name");
    if (error) return setProblem(error.message);
    // Catering is ordered ahead, so it isn't sold out "today".
    const everyday = ((rows ?? []) as unknown as Item[]).filter((i) => !i.is_catering);
    setItems(everyday);
    const { data: groups } = await supabase.from("modifier_groups").select("id").in("menu_item_id", everyday.map((i) => i.id));
    const groupIds = (groups ?? []).map((g) => g.id as string);
    const { data: options } = groupIds.length
      ? await supabase.from("modifier_options").select("id, name, group_id, sold_out_until").in("group_id", groupIds)
      : { data: [] };
    const byName = new Map<string, AddOn & { groups: Set<string> }>();
    for (const o of (options ?? []) as Option[]) {
      const key = keyOf(o.name);
      const entry = byName.get(key) ?? { key, name: o.name.trim(), items: 0, soldOut: false, groups: new Set<string>() };
      entry.groups.add(o.group_id);
      entry.items = entry.groups.size;
      entry.soldOut ||= isSoldOut(o);
      byName.set(key, entry);
    }
    setAddOns(Array.from(byName.values()).sort((a, b) => a.name.localeCompare(b.name)));
  }, [storeId]);

  useEffect(() => {
    queueMicrotask(load);
  }, [load]);

  const change = async (what: Change, soldOut: boolean) => {
    const key = what.kind === "item" ? what.id : `o:${keyOf(what.name)}`;
    setBusy(key);
    setProblem(null);
    const { error } = await browserSupabase().rpc("set_sold_out", {
      p_location: storeId,
      p_sold_out: soldOut,
      ...(what.kind === "item" ? { p_item: what.id } : { p_option_name: what.name }),
    });
    if (error) setProblem(`Couldn't change it: ${error.message}`);
    await load();
    setBusy(null);
  };

  const soldItems = (items ?? []).filter((i) => isSoldOut(i));
  const soldAddOns = addOns.filter((a) => a.soldOut);
  const count = soldItems.length + soldAddOns.length;
  const q = query.trim().toLowerCase();

  // The menu, by its sections, in menu order.
  const sections = useMemo(() => {
    const map = new Map<string, { name: string; order: number; items: Item[] }>();
    for (const i of items ?? []) {
      if (q && !i.name.toLowerCase().includes(q)) continue;
      const name = i.menu_categories?.name ?? "Other";
      const s = map.get(name) ?? { name, order: i.menu_categories?.sort_order ?? 999, items: [] };
      s.items.push(i);
      map.set(name, s);
    }
    return Array.from(map.values()).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
  }, [items, q]);
  const shownAddOns = addOns.filter((a) => !q || a.name.toLowerCase().includes(q));

  // One switch: the whole row, so it's easy to hit on a tablet. (Called as a
  // function, so a tap doesn't rebuild the buttons and lose the focus.)
  const row = ({ label, sub, soldOut, busyKey, onTap }: { label: string; sub?: string; soldOut: boolean; busyKey: string; onTap: () => void }) => (
    <button
      key={busyKey}
      type="button"
      role="switch"
      aria-checked={soldOut}
      aria-label={`${label}: ${soldOut ? "sold out" : "in stock"}`}
      onClick={onTap}
      disabled={busy !== null}
      className={`flex w-full items-center justify-between gap-3 rounded-xl px-4 py-3.5 text-left ring-1 transition-colors disabled:cursor-wait ${
        soldOut ? "bg-red-50 ring-2 ring-red-500" : "bg-white ring-stone-200 hover:ring-stone-400"
      }`}
    >
      <span className="min-w-0">
        <span className={`block text-[16px] font-bold leading-snug ${soldOut ? "text-red-900" : "text-ink"}`}>{label}</span>
        {sub && <span className="block text-[13px] text-stone-500">{sub}</span>}
      </span>
      <span
        className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-extrabold uppercase tracking-wide ${
          soldOut ? "bg-red-600 text-white" : "bg-emerald-100 text-emerald-800"
        }`}
      >
        {busy === busyKey ? <Loader2 className="size-4 animate-spin" aria-hidden /> : soldOut ? <Ban className="size-4" aria-hidden /> : <Check className="size-4" aria-hidden />}
        {soldOut ? "Sold out" : "In stock"}
      </span>
    </button>
  );

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-[13px] font-bold ring-1 ${count ? "bg-red-600 ring-red-600 hover:bg-red-700" : "ring-white/25 hover:bg-white/10"}`}
      >
        <Ban className="size-4" aria-hidden />
        Sold out
        {count > 0 && <span className="rounded-full bg-white px-1.5 text-[12px] font-extrabold text-red-700">{count}</span>}
      </button>

      {open && (
        <div className="fixed inset-0 z-30 overflow-y-auto bg-cream-deep text-ink" role="dialog" aria-modal="true" aria-label="Sold out today">
          <div className="sticky top-0 z-10 flex items-center gap-3 bg-ink px-4 py-3 text-white">
            <div className="min-w-0">
              <p className="font-display text-xl font-extrabold">Sold out today</p>
              <p className="text-[13px] text-stone-300">Tap to mark it sold out. Everything comes back on its own at 4 AM.</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setQuery("");
              }}
              className="ml-auto flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-[14px] font-extrabold text-ink"
            >
              <X className="size-4" aria-hidden />
              Done
            </button>
          </div>

          {/* Room at the bottom for the "new orders" bar, which stays on top. */}
          <div className="mx-auto max-w-5xl space-y-6 p-4 pb-28">
            {problem && (
              <p className="rounded-lg bg-red-100 px-4 py-3 text-[15px] font-semibold text-red-900" role="alert">
                {problem}
              </p>
            )}

            {/* What's off right now, to bring back in one tap. */}
            {count > 0 && (
              <section aria-label="Sold out now" className="rounded-2xl bg-white p-4 ring-1 ring-stone-200">
                <h2 className="text-[13px] font-extrabold uppercase tracking-[0.12em] text-red-700">Sold out now ({count})</h2>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {[...soldItems.map((i) => ({ key: i.id, name: i.name, what: { kind: "item", id: i.id } as Change })), ...soldAddOns.map((a) => ({ key: `o:${a.key}`, name: a.name, what: { kind: "option", name: a.name } as Change }))].map(
                    ({ key, name, what }) => (
                      <li key={key} className="flex items-center gap-2 rounded-full bg-red-50 py-1 pl-3.5 pr-1 ring-1 ring-red-200">
                        <span className="text-[14px] font-bold text-red-900">{name}</span>
                        <button
                          type="button"
                          onClick={() => change(what, false)}
                          disabled={busy !== null}
                          className="rounded-full bg-emerald-600 px-3 py-1.5 text-[12px] font-extrabold uppercase tracking-wide text-white hover:bg-emerald-700"
                        >
                          {busy === key ? "..." : "Back in stock"}
                        </button>
                      </li>
                    )
                  )}
                </ul>
              </section>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex rounded-xl bg-white p-1 ring-1 ring-stone-200" role="tablist" aria-label="What to mark">
                {(
                  [
                    ["items", "Menu items"],
                    ["addons", "Add-ons"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={tab === key}
                    onClick={() => setTab(key)}
                    className={`rounded-lg px-4 py-2 text-[14px] font-extrabold ${tab === key ? "bg-ink text-white" : "text-stone-600 hover:text-ink"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <label className="relative min-w-[14rem] flex-1">
                <span className="sr-only">Find</span>
                <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-stone-400" aria-hidden />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={tab === "items" ? "Find an item" : "Find an add-on (bacon, provolone...)"}
                  className="w-full rounded-xl border border-stone-300 bg-white py-3 pl-10 pr-4 text-[15px] outline-none focus:border-brand focus:ring-4 focus:ring-brand/10"
                />
              </label>
            </div>

            {!items ? (
              <Loader2 className="mx-auto my-16 size-8 animate-spin text-brand" aria-label="Loading the menu" />
            ) : tab === "items" ? (
              sections.length ? (
                sections.map((s) => (
                  <section key={s.name} aria-label={s.name}>
                    <h2 className="px-1 pb-2 text-[13px] font-extrabold uppercase tracking-[0.12em] text-stone-600">{s.name}</h2>
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {s.items.map((i) => {
                        const off = isSoldOut(i);
                        return row({ label: i.name, soldOut: off, busyKey: i.id, onTap: () => change({ kind: "item", id: i.id }, !off) });
                      })}
                    </div>
                  </section>
                ))
              ) : (
                <p className="py-10 text-center text-stone-500">No items match &ldquo;{query}&rdquo;.</p>
              )
            ) : shownAddOns.length ? (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {shownAddOns.map((a) =>
                  row({
                    label: a.name,
                    sub: `On ${a.items} item${a.items === 1 ? "" : "s"}`,
                    soldOut: a.soldOut,
                    busyKey: `o:${a.key}`,
                    onTap: () => change({ kind: "option", name: a.name }, !a.soldOut),
                  })
                )}
              </div>
            ) : (
              <p className="py-10 text-center text-stone-500">No add-ons match &ldquo;{query}&rdquo;.</p>
            )}
          </div>
        </div>
      )}
    </>
  );
}
