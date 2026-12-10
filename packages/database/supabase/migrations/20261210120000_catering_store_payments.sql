-- Paid in Clover, for catering too (the pay_at_store_sync migration).
--
-- 1. The every-2-minutes check only looked at orders PLACED in the last 3
--    days, so a catering order booked days ahead and paid at pickup or on
--    delivery was never marked paid. It now goes by when the order is FOR
--    (and still placed within the last 30 days).
-- 2. Orders placed "by invoice" (before that option was retired) are
--    checked too: paid on their order in Clover, they're marked paid.
-- 3. A catering order paid ahead of its day (by phone, say) is marked paid
--    but stays on the store screen until it's done; anything else paid in
--    Clover is completed, as before.

CREATE OR REPLACE FUNCTION public.orders_awaiting_store_payment(p_limit INT DEFAULT 50)
RETURNS TABLE (id UUID, clover_order_id TEXT, location_id UUID, total_amount NUMERIC) AS $$
  SELECT o.id, o.clover_order_id, o.location_id, o.total_amount
  FROM public.orders o
  WHERE o.payment_method IN ('in_store', 'invoice')
    AND o.payment_status = 'unpaid'
    AND o.clover_order_id IS NOT NULL
    AND o.status <> 'cancelled'
    AND o.total_amount > 0
    AND COALESCE(o.requested_ready_at, o.created_at) > now() - interval '3 days'
    AND o.created_at > now() - interval '30 days'
  ORDER BY COALESCE(o.requested_ready_at, o.created_at)
  LIMIT p_limit;
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public;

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
      status = CASE
        WHEN status IN ('completed', 'cancelled') THEN status
        -- Catering paid before its day: still to be made.
        WHEN is_catering AND COALESCE(requested_ready_at, created_at) > now() + interval '1 hour' THEN status
        ELSE 'completed'
      END
  WHERE id = p_order_id AND payment_method IN ('in_store', 'invoice') AND payment_status = 'unpaid';
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n > 0;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.orders_awaiting_store_payment(INT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mark_paid_at_store(UUID, NUMERIC, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.orders_awaiting_store_payment(INT) TO service_role;
GRANT EXECUTE ON FUNCTION public.mark_paid_at_store(UUID, NUMERIC, TEXT, TEXT) TO service_role;

-- The every-2-minutes job: the same as before, but it runs whenever
-- orders_awaiting_store_payment() has something (one rule, in one place).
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
        -- Only when there's an order to ask Clover about.
        WHERE EXISTS (SELECT 1 FROM public.orders_awaiting_store_payment(1));
      $cmd$
    );
  ELSE
    RAISE NOTICE 'pg_cron or pg_net is not available: the every-2-minutes payment check is not scheduled.';
  END IF;
END $$;
