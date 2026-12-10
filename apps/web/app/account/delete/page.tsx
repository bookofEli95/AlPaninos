import type { Metadata } from "next";
import DeleteAccount from "@/components/account/delete-account";

export const metadata: Metadata = {
  title: "Delete Your Account",
  description: "Delete your Al Panino's account, on the website and the app.",
  robots: { index: false },
};

// The link Google Play shows for deleting an account, and where the
// account page's "Delete my account" goes.
export default function DeleteAccountPage() {
  return (
    <section className="grain bg-ink text-white">
      <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6 sm:py-20">
        <DeleteAccount />
      </div>
    </section>
  );
}
