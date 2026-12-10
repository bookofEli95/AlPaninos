"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Loader2, Trash2, X } from "lucide-react";
import { browserSupabase, useSession } from "@/lib/browser-supabase";

// Deleting an account for good (functions/delete-account), from the account
// page's link -- and the page Google Play links to, so it explains itself
// to someone who isn't signed in yet. The same account as the app.
const GOES = ["Your sign-in, name, email and phone number", "Your PaninoPoints, rewards and spin prizes", "Your saved addresses and favourites"];

export default function DeleteAccount() {
  const { ready, user, isMember } = useSession();
  const [points, setPoints] = useState<number | null>(null);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!isMember || !user) return;
    browserSupabase()
      .from("profiles")
      .select("panino_points")
      .eq("id", user.id)
      .maybeSingle()
      .then(({ data }) => setPoints((data as { panino_points?: number } | null)?.panino_points ?? 0));
  }, [isMember, user]);

  const remove = async () => {
    setBusy(true);
    setProblem(null);
    const supabase = browserSupabase();
    const { data, error } = await supabase.functions.invoke("delete-account", { method: "POST" });
    if (error || !data?.deleted) {
      const body = error ? await (error as { context?: Response }).context?.json?.().catch(() => null) : data;
      setProblem(body?.message ?? "We couldn't delete your account just now. Please try again.");
      setBusy(false);
      return;
    }
    // The account is gone; this only clears the sign-in on this browser.
    await supabase.auth.signOut().catch(() => {});
    setDone(true);
    setBusy(false);
  };

  const heading = "font-display text-4xl font-extrabold tracking-tight sm:text-5xl";

  if (done) {
    return (
      <div className="text-center">
        <span className="mx-auto flex size-16 items-center justify-center rounded-full bg-white/10 text-gold">
          <Check className="size-8" aria-hidden />
        </span>
        <h1 className={`mt-6 ${heading}`}>Your account is deleted.</h1>
        <p className="mt-4 text-lg text-stone-300">Thanks for being part of the famiglia. You&apos;re always welcome back.</p>
        <Link href="/" className="mt-8 inline-block rounded-lg bg-brand px-7 py-4 text-[14px] font-extrabold uppercase tracking-wide text-white hover:bg-brand-dark">
          Back to Al Panino&apos;s
        </Link>
      </div>
    );
  }

  return (
    <div>
      <span className="flex size-16 items-center justify-center rounded-full bg-white/10 text-gold">
        <Trash2 className="size-8" aria-hidden />
      </span>
      <h1 className={`mt-6 ${heading}`}>Delete your account</h1>
      <p className="mt-4 text-lg text-stone-300">
        Your Al Panino&apos;s account is the same on alpaninos.com and in the app, so deleting it here deletes it from both. It can&apos;t be undone.
      </p>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl bg-white/5 p-5 ring-1 ring-white/10">
          <p className="text-[13px] font-extrabold font-accent uppercase tracking-[0.14em] text-gold">Deleted for good</p>
          <ul className="mt-3 space-y-2 text-[15px] text-stone-200">
            {GOES.map((t) => (
              <li key={t} className="flex gap-2">
                <X className="mt-0.5 size-4 shrink-0 text-red-400" aria-hidden />
                {t}
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-xl bg-white/5 p-5 ring-1 ring-white/10">
          <p className="text-[13px] font-extrabold font-accent uppercase tracking-[0.14em] text-gold">Kept</p>
          <p className="mt-3 text-[15px] text-stone-200">
            Your past orders, in the store&apos;s sales records, without your name or contact details.
          </p>
        </div>
      </div>

      {!ready || (isMember && points === null) ? (
        <Loader2 className="mt-8 size-7 animate-spin text-gold" aria-label="Loading" />
      ) : !isMember ? (
        <div className="mt-8">
          <p className="text-[15px] text-stone-300">Sign in to the account you want to delete. In the app, it&apos;s at the bottom of the Profile tab.</p>
          <Link
            href="/signin?next=/account/delete"
            className="mt-5 inline-block rounded-lg bg-brand px-7 py-4 text-[14px] font-extrabold uppercase tracking-wide text-white hover:bg-brand-dark"
          >
            Sign In to Continue
          </Link>
        </div>
      ) : (
        <div className="mt-8 rounded-xl bg-white p-6 text-ink">
          <p className="text-[15px]">
            Signed in as <strong>{user?.email}</strong>
            {points ? (
              <>
                , with <strong>{points.toLocaleString()} PaninoPoints</strong>
              </>
            ) : null}
            .
          </p>
          <label className="mt-4 flex cursor-pointer items-start gap-3">
            <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} className="mt-1 size-4 shrink-0 accent-[#a61c14]" />
            <span className="text-[15px]">I understand my account{points ? ", points" : ""} and rewards will be gone for good.</span>
          </label>
          <button
            type="button"
            onClick={remove}
            disabled={!sure || busy}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-brand py-3.5 text-[14px] font-extrabold uppercase tracking-wide text-white hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Trash2 className="size-4" aria-hidden />}
            {busy ? "Deleting..." : "Delete My Account"}
          </button>
          {problem && (
            <p role="alert" className="mt-3 text-[14px] font-semibold text-brand">
              {problem}
            </p>
          )}
          <Link href="/account" className="mt-4 block text-center text-[14px] font-bold text-stone-600 underline underline-offset-4 hover:text-ink">
            Keep my account
          </Link>
        </div>
      )}
    </div>
  );
}
