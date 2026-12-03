"use client";

import Link from "next/link";
import { useSession } from "@/lib/browser-supabase";

const primary = "rounded-lg bg-gold px-6 py-3.5 text-[14px] font-extrabold uppercase tracking-wide text-ink hover:bg-white";
const secondary = "rounded-lg px-6 py-3.5 text-[14px] font-extrabold uppercase tracking-wide text-white ring-1 ring-white/30 hover:bg-white/10";

// The Rewards banner's buttons: Join for Free for someone who isn't a
// member yet; a member gets to their rewards and their next order instead.
// Kept invisible (but taking their space) until it's known which.
export default function RewardsHeroActions() {
  const { ready, isMember } = useSession();
  if (ready && isMember) {
    return (
      <div className="flex flex-wrap gap-3">
        <Link href="/menu" className={primary}>
          Start an Order
        </Link>
        <Link href="#my-rewards" className={secondary}>
          My Rewards
        </Link>
      </div>
    );
  }
  return (
    <div className={`flex flex-wrap gap-3 ${ready ? "" : "invisible"}`}>
      <Link href="/join" className={primary}>
        Join for Free
      </Link>
      <Link href="/signin?next=/rewards" className={secondary}>
        Sign In
      </Link>
    </div>
  );
}
