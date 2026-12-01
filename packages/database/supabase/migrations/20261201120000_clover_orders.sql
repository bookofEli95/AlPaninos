-- Website orders on the Clover POS.
--
-- Each new order is also created as an order in the store's Clover (its
-- items, options and notes, the customer, the pickup time), under a
-- "Website Pickup" order type, and printed on the store's order printer:
--   * pay at the store / invoice: an open order, paid at the counter;
--   * by card: the card is charged on that Clover order, so it shows paid
--     (the pay-order function). If Clover can't take the payment on the
--     order, the card is charged on its own and the order is recorded in
--     Clover as paid online, so nobody charges it again.
-- An unpaid order cancelled on the store screen comes off Clover too.
--
-- Which Clover each store uses: store_clover, one row per store (delete a
-- row to stop sending that store's orders). The Clover API token is the
-- CLOVER_API_TOKEN secret on the Edge Functions. Only the database and the
-- functions read store_clover (row level security, no policies).

CREATE TABLE IF NOT EXISTS public.store_clover (
  location_id UUID PRIMARY KEY REFERENCES public.locations(id) ON DELETE CASCADE,
  merchant_id TEXT NOT NULL CHECK (merchant_id ~ '^[A-Z0-9]{13}$'),
  -- Print a ticket on the store's order printer (catering never prints:
  -- the store calls to confirm it first).
  print_orders BOOLEAN NOT NULL DEFAULT true
);
ALTER TABLE public.store_clover ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_clover FROM anon, authenticated;

INSERT INTO public.store_clover (location_id, merchant_id)
SELECT id, 'YWDQF2D3KZK61' FROM public.locations WHERE name LIKE 'London%'
ON CONFLICT (location_id) DO UPDATE SET merchant_id = EXCLUDED.merchant_id;

-- The order's Clover order, once it's there; clover_claimed_at while it's
-- being sent (so two calls can't send it twice).
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS clover_order_id TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS clover_claimed_at TIMESTAMPTZ;
