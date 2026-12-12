// The Welcome Wheel's official rules: shown from the wheel itself ("Official
// rules", components/WheelRulesSheet.tsx) and in Terms & Legal. App stores
// require a prize promotion's rules in the app, saying Apple and Google
// aren't involved.
//
// The odds must match claim_wheel_prize() in the database (the latest
// spin_wheel migration) -- change both together. The same text is on the
// website's Terms page (apps/web/app/terms/page.tsx); keep the two in step.
export const WHEEL_RULES: { heading: string; body: string }[] = [
  {
    heading: 'Sponsor',
    body: "The Welcome Wheel is a free promotion run by Al Panino's, 525 Richmond St, London, Ontario. Apple Inc. and Google LLC are not sponsors of the Welcome Wheel and are not involved in it in any way.",
  },
  {
    heading: 'Who Can Spin',
    body: "Every Al Panino's account gets one free spin, in the app. Creating an account is free, and no purchase is necessary to spin or to win.",
  },
  {
    heading: 'How Prizes Are Chosen',
    body: 'Every spin wins one prize. The prize is chosen at random by our system at the moment you spin, with the odds below. The wedges on the wheel are all the same size, whatever their odds.',
  },
  {
    heading: 'Prizes and Odds',
    body: "A free choice of pop, up to $5 (50%); free fries, up to $8 (20%); free specialty fries -- Greek, Philly, Fries N Gravy, Pulled Pork or Jalapeño Popper (10%); 25% off your next order (10%); a free sandwich from The Mob (5%); 1,000 PaninoPoints (4%); the Grand Prize, a free order up to $150 (1%).",
  },
  {
    heading: 'Using Your Prize',
    body: 'PaninoPoints are added to your balance straight away. Every other prize is saved to your account and can be used once, on an order in the app or at alpaninos.com -- choose it at checkout. The Grand Prize takes up to $150 off one order; anything over that is paid as usual.',
  },
  {
    heading: 'Other Terms',
    body: "Prizes have no cash value, can't be exchanged for cash or moved to another account, and end if the account is deleted. Al Panino's may change or end the Welcome Wheel at any time. Void where prohibited by law.",
  },
];
