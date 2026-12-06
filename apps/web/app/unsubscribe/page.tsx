import type { Metadata } from "next";
import Link from "next/link";
import { MailX } from "lucide-react";

export const metadata: Metadata = {
  title: "Unsubscribe",
  robots: { index: false },
};

// The "unsubscribe" link in a "we miss you" email: one button to stop them
// (a POST to /api/unsubscribe, so a link scanner opening the email never
// unsubscribes anyone), then how it went. Order receipts keep coming.
export default async function UnsubscribePage({ searchParams }: PageProps<"/unsubscribe">) {
  const { t, done, failed } = await searchParams;
  const token = typeof t === "string" ? t : "";
  return (
    <section className="grain bg-ink text-white">
      <div className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-4 py-20 text-center">
        <span className="flex size-16 items-center justify-center rounded-full bg-white/10 text-gold">
          <MailX className="size-8" aria-hidden />
        </span>
        {done ? (
          <>
            <h1 className="mt-6 font-display text-4xl font-extrabold tracking-tight">You&apos;re unsubscribed.</h1>
            <p className="mt-4 text-lg text-stone-300">No more reminder emails from us. You&apos;ll still get the receipt and updates for every order you place.</p>
          </>
        ) : failed || !token ? (
          <>
            <h1 className="mt-6 font-display text-4xl font-extrabold tracking-tight">That link didn&apos;t work.</h1>
            <p className="mt-4 text-lg text-stone-300">Use the unsubscribe link in the latest email from us, or contact us and we&apos;ll take care of it.</p>
            <Link href="/support" className="mt-8 rounded-lg bg-brand px-7 py-4 text-[14px] font-extrabold uppercase tracking-wide text-white hover:bg-brand-dark">
              Contact Us
            </Link>
          </>
        ) : (
          <>
            <h1 className="mt-6 font-display text-4xl font-extrabold tracking-tight">Stop reminder emails?</h1>
            <p className="mt-4 text-lg text-stone-300">We&apos;ll stop the occasional emails about your PaninoPoints. Receipts and order updates still come.</p>
            <form method="post" action={`/api/unsubscribe?t=${encodeURIComponent(token)}`} className="mt-8">
              <input type="hidden" name="from" value="page" />
              <button type="submit" className="rounded-lg bg-brand px-7 py-4 text-[14px] font-extrabold uppercase tracking-wide text-white hover:bg-brand-dark">
                Unsubscribe
              </button>
            </form>
          </>
        )}
        <Link href="/" className="mt-6 text-[14px] font-bold text-stone-300 underline decoration-gold underline-offset-4 hover:text-white">
          Back to Al Panino&apos;s
        </Link>
      </div>
    </section>
  );
}
