"use client";

import { useEffect, useState } from "react";
import { browserSupabase, useSession } from "@/lib/browser-supabase";

// The signed-in member's PaninoPoints balance -- null for a guest, or
// while it loads. Read again when they come back to the tab, so a reward
// just redeemed (or points just added) shows.
const known = new Map<string, number>();

export function usePointsBalance(): number | null {
  const { ready, isMember, user } = useSession();
  const id = ready && isMember ? (user?.id ?? null) : null;
  const [seen, setSeen] = useState<{ id: string; points: number } | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    const read = () =>
      browserSupabase()
        .from("profiles")
        .select("panino_points")
        .eq("id", id)
        .maybeSingle()
        .then(({ data }) => {
          if (cancelled || !data) return;
          known.set(id, data.panino_points ?? 0);
          setSeen({ id, points: data.panino_points ?? 0 });
        });
    read();
    const onVisible = () => document.visibilityState === "visible" && read();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [id]);

  if (!id) return null;
  return seen?.id === id ? seen.points : (known.get(id) ?? null);
}
