"use client";

import { useCallback, useSyncExternalStore } from "react";
import { browserSupabase } from "./browser-supabase";
import type { WeekHours } from "./hours";

// A store's hours as they are right now. Pages are built ahead and kept for
// a few minutes, but the store screen can pause orders or close early at
// any moment -- so what says "Open now", and checkout, ask the database
// themselves: on opening, every minute, and on coming back to the tab. One
// request per store, however many places show it.
type Entry = { hours: WeekHours | null | undefined; listeners: Set<() => void>; stop: (() => void) | null };
const entries = new Map<string, Entry>();
const entryFor = (storeId: string) => {
  let entry = entries.get(storeId);
  if (!entry) entries.set(storeId, (entry = { hours: undefined, listeners: new Set(), stop: null }));
  return entry;
};

async function refresh(storeId: string) {
  const { data, error } = await browserSupabase().from("locations").select("hours").eq("id", storeId).maybeSingle();
  if (error || !data) return; // Keep what's showing.
  const entry = entryFor(storeId);
  const next = (data as { hours: WeekHours | null }).hours ?? null;
  if (JSON.stringify(next) === JSON.stringify(entry.hours)) return;
  entry.hours = next;
  entry.listeners.forEach((l) => l());
}

// The hours from the page until the live ones are in.
export function useLiveHours(storeId: string | null | undefined, fromPage: WeekHours | null): WeekHours | null {
  const subscribe = useCallback(
    (listener: () => void) => {
      if (!storeId) return () => {};
      const entry = entryFor(storeId);
      entry.listeners.add(listener);
      if (!entry.stop) {
        const check = () => document.visibilityState === "visible" && void refresh(storeId);
        check();
        const timer = setInterval(check, 60_000);
        document.addEventListener("visibilitychange", check);
        entry.stop = () => {
          clearInterval(timer);
          document.removeEventListener("visibilitychange", check);
          entry.stop = null;
        };
      }
      return () => {
        entry.listeners.delete(listener);
        if (!entry.listeners.size) entry.stop?.();
      };
    },
    [storeId]
  );
  const live = useSyncExternalStore(
    subscribe,
    () => (storeId ? entryFor(storeId).hours : undefined),
    () => undefined
  );
  return live === undefined ? fromPage : live;
}
