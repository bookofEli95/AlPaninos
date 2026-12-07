-- Pay at pickup, paid in Clover: every 2 minutes the sync-store-payments
-- Edge Function asks Clover about the open pay-at-pickup orders. Once the
-- cashier has taken payment on the website order in Clover (card or cash),
-- the order is marked paid -- the amount, the card, Clover's payment id,
-- the time -- and, since they're at the counter, completed (which gives
-- the customer their PaninoPoints and any challenge bonus).
--
-- The store's copy of the order isn't emailed again (send-order-notification
-- only sends it once), and the order is already in Clover.

-- The pay-at-pickup orders still waiting for payment, in Clover, from the
-- last 3 days.
CREATE OR REPLACE FUNCTION public.orders_awaiting_store_payment(p_limit INT DEFAULT 50)
RETURNS TABLE (id UUID, clover_order_id TEXT, location_id UUID, total_amount NUMERIC) AS $$
  SELECT o.id, o.clover_order_id, o.location_id, o.total_amount
  FROM public.orders o
  WHERE o.payment_method = 'in_store'
    AND o.payment_status = 'unpaid'
    AND o.clover_order_id IS NOT NULL
    AND o.status <> 'cancelled'
    AND o.total_amount > 0
    AND o.created_at > now() - interval '3 days'
  ORDER BY o.created_at
  LIMIT p_limit;
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public;

-- Paid at the store: the payment, and (unless it's already done or
-- cancelled) completed. Only a pay-at-pickup order still unpaid; says
-- whether it changed anything.
CREATE OR REPLACE FUNCTION public.mark_paid_at_store(p_order_id UUID, p_amount NUMERIC, p_ref TEXT, p_card TEXT)
RETURNS BOOLEAN AS $$
DECLARE
  n INT;
BEGIN
  UPDATE public.orders
  SET payment_status = 'paid',
      paid_at = now(),
      amount_paid = p_amount,
      payment_ref = p_ref,
      card_summary = p_card,
      status = CASE WHEN status IN ('completed', 'cancelled') THEN status ELSE 'completed' END
  WHERE id = p_order_id AND payment_method = 'in_store' AND payment_status = 'unpaid';
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n > 0;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Only the server (sync-store-payments, with the service role key) runs these.
REVOKE ALL ON FUNCTION public.orders_awaiting_store_payment(INT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mark_paid_at_store(UUID, NUMERIC, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.orders_awaiting_store_payment(INT) TO service_role;
GRANT EXECUTE ON FUNCTION public.mark_paid_at_store(UUID, NUMERIC, TEXT, TEXT) TO service_role;

-- The key the every-2-minutes job calls the function with (app_secrets,
-- as in the winback_emails migration -- made here too, if that's not run).
CREATE TABLE IF NOT EXISTS public.app_secrets (
  name TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
ALTER TABLE public.app_secrets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_secrets FROM anon, authenticated;
INSERT INTO public.app_secrets (name, value)
VALUES ('store_payments_key', md5(random()::text || clock_timestamp()::text) || md5(random()::text || clock_timestamp()::text))
ON CONFLICT (name) DO NOTHING;

-- Every 2 minutes. Where pg_cron and pg_net are available (on Supabase).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron')
     AND EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'net') THEN
    CREATE EXTENSION IF NOT EXISTS pg_cron;
    PERFORM cron.schedule(
      'store-payments',
      '*/2 * * * *',
      $cmd$
        SELECT net.http_post(
          url := 'https://wyiubpjcnzglndapsctu.supabase.co/functions/v1/sync-store-payments',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-sync-key', (SELECT value FROM public.app_secrets WHERE name = 'store_payments_key')
          ),
          body := '{}'::jsonb,
          timeout_milliseconds := 60000
        )
        -- Only when there's an open pay-at-pickup order to ask about.
        WHERE EXISTS (
          SELECT 1 FROM public.orders
          WHERE payment_method = 'in_store' AND payment_status = 'unpaid' AND clover_order_id IS NOT NULL
            AND status <> 'cancelled' AND total_amount > 0 AND created_at > now() - interval '3 days'
        );
      $cmd$
    );
  ELSE
    RAISE NOTICE 'pg_cron or pg_net is not available: the every-2-minutes payment check is not scheduled.';
  END IF;
END $$;
