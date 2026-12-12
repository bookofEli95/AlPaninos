import type { Metadata } from "next";
import { FileText } from "lucide-react";
import InfoPage from "@/components/info-page";

export const metadata: Metadata = {
  title: "Terms & Legal",
  description: "The terms for ordering from Al Panino's online and in the app.",
};

// Generic placeholder copy (the app's, apps/mobile/app/(main)/legal.tsx)
// -- have an actual lawyer review this before Al Paninos takes real
// orders and payments from the public.
// The Welcome Wheel's official rules: the same text as the app's
// (apps/mobile/lib/wheelRules.ts, shown on the wheel and in its Terms) --
// keep the two in step. The odds match claim_wheel_prize() in the database.
const WHEEL_RULES = [
  {
    heading: "Sponsor",
    body: "The Welcome Wheel is a free promotion run by Al Panino's, 525 Richmond St, London, Ontario. Apple Inc. and Google LLC are not sponsors of the Welcome Wheel and are not involved in it in any way.",
  },
  {
    heading: "Who Can Spin",
    body: "Every Al Panino's account gets one free spin, in the app. Creating an account is free, and no purchase is necessary to spin or to win.",
  },
  {
    heading: "How Prizes Are Chosen",
    body: "Every spin wins one prize. The prize is chosen at random by our system at the moment you spin, with the odds below. The wedges on the wheel are all the same size, whatever their odds.",
  },
  {
    heading: "Prizes and Odds",
    body: "A free choice of pop, up to $5 (50%); free fries, up to $8 (20%); free specialty fries -- Greek, Philly, Fries N Gravy, Pulled Pork or Jalapeño Popper (10%); 25% off your next order (10%); a free sandwich from The Mob (5%); 1,000 PaninoPoints (4%); the Grand Prize, a free order up to $150 (1%).",
  },
  {
    heading: "Using Your Prize",
    body: "PaninoPoints are added to your balance straight away. Every other prize is saved to your account and can be used once, on an order in the app or at alpaninos.com -- choose it at checkout. The Grand Prize takes up to $150 off one order; anything over that is paid as usual.",
  },
  {
    heading: "Other Terms",
    body: "Prizes have no cash value, can't be exchanged for cash or moved to another account, and end if the account is deleted. Al Panino's may change or end the Welcome Wheel at any time. Void where prohibited by law.",
  },
];

const SECTIONS = [
  {
    heading: "Acceptance of Terms",
    body: "By using the Al Panino's website or app, you agree to these terms. If you do not agree, please do not use them.",
  },
  {
    heading: "Orders and Payment",
    body: "All orders are subject to availability and confirmation by the restaurant. Menu prices do not include tax, which is added at checkout. Where card payment is offered, you can pay by card when you place your order and add an optional tip; your card is charged when the order is placed. Otherwise you pay when you pick up your order or when it is delivered. Orders may be cancelled by the restaurant if items become unavailable, and an order paid by card that we cancel is refunded to that card.",
  },
  {
    heading: "Catering",
    body: "Catering orders need to be placed by 6 PM the day before, and custom catering needs 48 hours' notice. We call to confirm the details of every catering order before we start preparing it. Catering can be paid by card when you order or at pickup or delivery. If anything changes when we confirm, we adjust the payment to match.",
  },
  {
    heading: "Cancellations and Refunds",
    body: "To cancel or request a refund for an order, contact us as soon as possible from the Customer Support page. Once an order has entered preparation, a refund may not be possible.",
  },
  {
    heading: "Account Responsibility",
    body: "You are responsible for keeping your account information accurate and your login credentials secure.",
  },
  ...WHEEL_RULES.map((rule) => ({ heading: `Welcome Wheel: ${rule.heading}`, body: rule.body })),
  {
    heading: "Limitation of Liability",
    body: "Al Panino's is not liable for indirect or incidental damages arising from use of the website or app, to the extent permitted by law.",
  },
  {
    heading: "Changes to These Terms",
    body: "We may update these terms from time to time. Continued use of the website or app after changes means you accept the updated terms.",
  },
];

export default function TermsPage() {
  return (
    <InfoPage
      title="Terms & Legal"
      icon={FileText}
      updated="December 2026"
      intro="The terms for ordering from Al Panino's online and in the app: orders, refunds, your account, and the Welcome Wheel's official rules."
      sections={SECTIONS}
    />
  );
}
