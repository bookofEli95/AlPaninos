-- A copy of every new order, emailed to the store: a backup to the store
-- screen (/staff), in case the tablet is off or misses the chime.
--
-- send-order-notification sends it:
--   * when an order is placed (paid at the store, or by invoice);
--   * when a card order is paid (card orders stay hidden until then).
-- orders.store_emailed_at records that the copy went out, so a repeated
-- call never sends it twice.
--
-- Where each store's copies go: store_order_emails, one row per store.
-- Only the database and the function read it (row level security with no
-- policies), so the address never shows on the website or in the app.
-- Change it in the Supabase table editor; delete a store's row to stop
-- its copies.

CREATE TABLE IF NOT EXISTS public.store_order_emails (
  location_id UUID PRIMARY KEY REFERENCES public.locations(id) ON DELETE CASCADE,
  email TEXT NOT NULL CHECK (email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')
);
ALTER TABLE public.store_order_emails ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_order_emails FROM anon, authenticated;

INSERT INTO public.store_order_emails (location_id, email)
SELECT id, 'alpaninoslondon@gmail.com' FROM public.locations WHERE name LIKE 'London%'
ON CONFLICT (location_id) DO UPDATE SET email = EXCLUDED.email;

ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS store_emailed_at TIMESTAMPTZ;

-- A new order (not a card order waiting to be paid).
DROP TRIGGER IF EXISTS on_order_placed_notify ON public.orders;
CREATE TRIGGER on_order_placed_notify
  AFTER INSERT ON public.orders
  FOR EACH ROW
  WHEN (NEW.payment_status NOT IN ('awaiting', 'charging'))
  EXECUTE FUNCTION supabase_functions.http_request(
    'https://wyiubpjcnzglndapsctu.supabase.co/functions/v1/send-order-notification',
    'POST',
    '{"Content-type":"application/json"}',
    '{}',
    '5000'
  );

-- A card order, once it's paid.
DROP TRIGGER IF EXISTS on_order_paid_notify ON public.orders;
CREATE TRIGGER on_order_paid_notify
  AFTER UPDATE OF payment_status ON public.orders
  FOR EACH ROW
  WHEN (NEW.payment_status = 'paid' AND OLD.payment_status IS DISTINCT FROM 'paid')
  EXECUTE FUNCTION supabase_functions.http_request(
    'https://wyiubpjcnzglndapsctu.supabase.co/functions/v1/send-order-notification',
    'POST',
    '{"Content-type":"application/json"}',
    '{}',
    '5000'
  );
