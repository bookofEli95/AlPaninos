-- A safety net under every order (functions/order-watch, every minute):
--
--   1. An order that didn't reach the store's Clover or its email is sent
--      again, a little longer apart each time (up to 8 tries).
--   2. Someone is told -- by email, and by notification on staff members'
--      phones with the app -- when an order still isn't in Clover after two
--      more tries, or when nobody has tapped it on the store screen (Start,
--      or Got It) a few minutes after it came in, while the store is open.
--
-- Who's told, and after how long, is set on the staff page (store_alerts);
-- with no address there, it's the store's own order email.

CREATE TABLE IF NOT EXISTS public.order_watch (
  order_id UUID PRIMARY KEY REFERENCES public.orders(id) ON DELETE CASCADE,
  seen_at TIMESTAMPTZ,
  tries INT NOT NULL DEFAULT 0,
  last_try_at TIMESTAMPTZ,
  unsent_alert_at TIMESTAMPTZ,
  unseen_alert_at TIMESTAMPTZ,
  alert_tries INT NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS public.store_alerts (
  location_id UUID PRIMARY KEY REFERENCES public.locations(id) ON DELETE CASCADE,
  emails TEXT[] NOT NULL DEFAULT '{}',
  -- NULL = don't tell anyone about orders nobody has tapped.
  unseen_minutes INT DEFAULT 5 CHECK (unseen_minutes BETWEEN 2 AND 120)
);
-- Only the database and the function touch these directly.
ALTER TABLE public.order_watch ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.order_watch, public.store_alerts FROM anon, authenticated;

INSERT INTO public.store_alerts (location_id) SELECT id FROM public.locations ON CONFLICT DO NOTHING;

-- Orders from before this are left alone (the first time it's run).
INSERT INTO public.order_watch (order_id, seen_at, tries)
SELECT id, now(), 99 FROM public.orders
WHERE NOT EXISTS (SELECT 1 FROM public.order_watch)
ON CONFLICT DO NOTHING;

-- ---- The store screen -----------------------------------------------------

CREATE OR REPLACE FUNCTION public.mark_orders_seen(p_orders UUID[])
RETURNS VOID AS $$
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Only staff can do that.';
  END IF;
  INSERT INTO public.order_watch (order_id, seen_at)
  SELECT id, now() FROM public.orders WHERE id = ANY(p_orders)
  ON CONFLICT (order_id) DO UPDATE SET seen_at = COALESCE(order_watch.seen_at, now());
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.get_store_alerts(p_location UUID)
RETURNS JSONB AS $$
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Only staff can see that.';
  END IF;
  RETURN (
    SELECT jsonb_build_object('emails', to_jsonb(COALESCE(a.emails, '{}')), 'unseen_minutes', a.unseen_minutes, 'store_email', e.email)
    FROM public.locations l
    LEFT JOIN public.store_alerts a ON a.location_id = l.id
    LEFT JOIN public.store_order_emails e ON e.location_id = l.id
    WHERE l.id = p_location
  );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.set_store_alerts(p_location UUID, p_emails TEXT[], p_unseen_minutes INT)
RETURNS JSONB AS $$
DECLARE
  v_emails TEXT[];
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Only staff can change that.';
  END IF;
  SELECT COALESCE(array_agg(DISTINCT lower(trim(e))), '{}') INTO v_emails
  FROM unnest(COALESCE(p_emails, '{}')) e WHERE trim(e) <> '';
  IF cardinality(v_emails) > 5 THEN
    RAISE EXCEPTION 'Up to 5 email addresses.';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(v_emails) e WHERE e !~ '^[^@[:space:],;]+@[^@[:space:],;]+\.[^@[:space:],;]+$') THEN
    RAISE EXCEPTION 'Check the email address.';
  END IF;
  INSERT INTO public.store_alerts (location_id, emails, unseen_minutes) VALUES (p_location, v_emails, p_unseen_minutes)
  ON CONFLICT (location_id) DO UPDATE SET emails = EXCLUDED.emails, unseen_minutes = EXCLUDED.unseen_minutes;
  RETURN public.get_store_alerts(p_location);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.mark_orders_seen(UUID[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_store_alerts(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_store_alerts(UUID, TEXT[], INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_orders_seen(UUID[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_store_alerts(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_store_alerts(UUID, TEXT[], INT) TO authenticated;

-- ---- For functions/order-watch ---------------------------------------------

-- What's wrong right now, one row per order. in_since: when the order
-- really came in (a card order, when it was paid).
CREATE OR REPLACE FUNCTION public.order_watch_list()
RETURNS TABLE (order_id UUID, location_id UUID, resend BOOLEAN, alert_unsent BOOLEAN, alert_unseen BOOLEAN) AS $$
  WITH o AS (
    SELECT ord.id, ord.location_id, ord.status,
      CASE WHEN ord.payment_method = 'online' THEN COALESCE(ord.paid_at, ord.created_at) ELSE ord.created_at END AS in_since,
      (ord.clover_order_id IS NULL AND EXISTS (SELECT 1 FROM public.store_clover c WHERE c.location_id = ord.location_id)) AS no_clover,
      (ord.store_emailed_at IS NULL AND EXISTS (SELECT 1 FROM public.store_order_emails e WHERE e.location_id = ord.location_id)) AS no_email,
      COALESCE(w.tries, 0) AS tries, w.last_try_at, w.seen_at, w.unsent_alert_at, w.unseen_alert_at, COALESCE(w.alert_tries, 0) AS alert_tries,
      a.unseen_minutes,
      public.store_hours_on(l.hours, (now() AT TIME ZONE 'America/Toronto')::date) AS today
    FROM public.orders ord
    JOIN public.locations l ON l.id = ord.location_id
    LEFT JOIN public.store_alerts a ON a.location_id = ord.location_id
    LEFT JOIN public.order_watch w ON w.order_id = ord.id
    WHERE ord.status NOT IN ('completed', 'cancelled')
      AND ord.payment_status NOT IN ('awaiting', 'charging')
      AND ord.created_at > now() - interval '3 days'
  ), r AS (
    SELECT o.id, o.location_id,
      (o.no_clover OR o.no_email)
        AND o.tries < 8
        AND o.in_since < now() - interval '90 seconds'
        AND o.in_since > now() - interval '1 day'
        AND (o.last_try_at IS NULL OR o.last_try_at < now() - make_interval(mins => LEAST(power(2, o.tries)::int, 30))) AS resend,
      (o.no_clover AND o.tries BETWEEN 2 AND 98 AND o.last_try_at < now() - interval '45 seconds'
        AND o.unsent_alert_at IS NULL AND o.alert_tries < 5) AS alert_unsent,
      -- Only while the store's open, counted from opening for an order
      -- that came in overnight.
      COALESCE(o.status = 'received' AND o.seen_at IS NULL AND o.unseen_alert_at IS NULL AND o.alert_tries < 5
        AND o.unseen_minutes IS NOT NULL
        AND (now() AT TIME ZONE 'America/Toronto')::time < (o.today ->> 'close')::time
        AND GREATEST(o.in_since, ((now() AT TIME ZONE 'America/Toronto')::date + (o.today ->> 'open')::time) AT TIME ZONE 'America/Toronto')
          < now() - make_interval(mins => o.unseen_minutes), false) AS alert_unseen
    FROM o
  )
  SELECT * FROM r WHERE r.resend OR r.alert_unsent OR r.alert_unseen;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- The orders to send again, counted as tried (so two runs at once never
-- take the same one).
CREATE OR REPLACE FUNCTION public.take_orders_to_resend(p_limit INT DEFAULT 20)
RETURNS TABLE (order_id UUID, tries INT) AS $$
  INSERT INTO public.order_watch AS w (order_id, tries, last_try_at)
  SELECT x.order_id, 1, now() FROM public.order_watch_list() x WHERE x.resend LIMIT p_limit
  ON CONFLICT (order_id) DO UPDATE SET tries = w.tries + 1, last_try_at = now()
    WHERE w.last_try_at IS NULL OR w.last_try_at < now() - interval '45 seconds'
  RETURNING w.order_id, w.tries;
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public;

-- The orders to tell someone about, counted as told. If no message gets
-- out, the function clears the two times and it's tried again next minute.
CREATE OR REPLACE FUNCTION public.take_order_alerts(p_limit INT DEFAULT 20)
RETURNS TABLE (order_id UUID, location_id UUID, unsent BOOLEAN, unseen BOOLEAN) AS $$
  WITH due AS (
    SELECT x.* FROM public.order_watch_list() x WHERE x.alert_unsent OR x.alert_unseen LIMIT p_limit
  ), told AS (
    INSERT INTO public.order_watch AS w (order_id, unsent_alert_at, unseen_alert_at, alert_tries)
    SELECT d.order_id, CASE WHEN d.alert_unsent THEN now() END, CASE WHEN d.alert_unseen THEN now() END, 1 FROM due d
    ON CONFLICT (order_id) DO UPDATE SET
      unsent_alert_at = COALESCE(w.unsent_alert_at, EXCLUDED.unsent_alert_at),
      unseen_alert_at = COALESCE(w.unseen_alert_at, EXCLUDED.unseen_alert_at),
      alert_tries = w.alert_tries + 1
    RETURNING w.order_id
  )
  SELECT d.order_id, d.location_id, d.alert_unsent, d.alert_unseen FROM due d JOIN told t ON t.order_id = d.order_id;
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.order_watch_list() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.take_orders_to_resend(INT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.take_order_alerts(INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.order_watch_list() TO service_role;
GRANT EXECUTE ON FUNCTION public.take_orders_to_resend(INT) TO service_role;
GRANT EXECUTE ON FUNCTION public.take_order_alerts(INT) TO service_role;

-- ---- Every minute, when there's something to do -----------------------------

CREATE TABLE IF NOT EXISTS public.app_secrets (name TEXT PRIMARY KEY, value TEXT NOT NULL);
ALTER TABLE public.app_secrets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_secrets FROM anon, authenticated;
INSERT INTO public.app_secrets (name, value)
VALUES ('order_watch_key', md5(random()::text || clock_timestamp()::text) || md5(random()::text || clock_timestamp()::text))
ON CONFLICT (name) DO NOTHING;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron')
     AND EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'net') THEN
    CREATE EXTENSION IF NOT EXISTS pg_cron;
    PERFORM cron.schedule(
      'order-watch',
      '* * * * *',
      $cmd$
        SELECT net.http_post(
          url := 'https://wyiubpjcnzglndapsctu.supabase.co/functions/v1/order-watch',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-watch-key', (SELECT value FROM public.app_secrets WHERE name = 'order_watch_key')
          ),
          body := '{}'::jsonb,
          timeout_milliseconds := 60000
        )
        WHERE EXISTS (SELECT 1 FROM public.order_watch_list());
      $cmd$
    );
  ELSE
    RAISE NOTICE 'pg_cron or pg_net is not available: the every-minute order check is not scheduled.';
  END IF;
END $$;
