-- "We miss you" emails: once a day, customers who haven't ordered in 3
-- weeks get one email with their PaninoPoints and what they're close to,
-- and a button back to the menu (the send-winback Edge Function). One email
-- per absence: not again until they've ordered and gone quiet again.
--
-- Who: a confirmed, real email (not a guest placeholder), not staff, not
-- unsubscribed, their last order (not cancelled, not catering) 21 to 180
-- days ago. Every email has an unsubscribe link (Canada's anti-spam law):
-- profiles.email_opt_out, set by that link (or by the customer).
--
-- The daily run is a pg_cron job calling the function with a key only the
-- database and the function know (app_secrets); the unsubscribe link is
-- signed with another, so it can't be made up for someone else.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS email_opt_out BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS winback_emailed_at TIMESTAMPTZ;

-- Keys only the server reads (row level security on, no policies).
CREATE TABLE IF NOT EXISTS public.app_secrets (
  name TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
ALTER TABLE public.app_secrets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_secrets FROM anon, authenticated;
INSERT INTO public.app_secrets (name, value)
SELECT k, md5(random()::text || clock_timestamp()::text) || md5(random()::text || clock_timestamp()::text)
FROM unnest(ARRAY['winback_key', 'unsubscribe_key']) AS k
ON CONFLICT (name) DO NOTHING;

-- Who's due a "we miss you" today, with what the email needs.
CREATE OR REPLACE FUNCTION public.winback_candidates(p_limit INT DEFAULT 200)
RETURNS TABLE (
  user_id UUID,
  email TEXT,
  first_name TEXT,
  points INT,
  last_order_at TIMESTAMPTZ,
  location_id UUID,
  last_items TEXT[]
) AS $$
  WITH last AS (
    SELECT DISTINCT ON (o.user_id) o.user_id, o.id, o.created_at, o.location_id
    FROM public.orders o
    WHERE o.user_id IS NOT NULL AND o.status <> 'cancelled' AND NOT COALESCE(o.is_catering, false)
    ORDER BY o.user_id, o.created_at DESC
  )
  SELECT l.user_id, u.email::text, NULLIF(trim(p.first_name), ''), COALESCE(p.panino_points, 0), l.created_at, l.location_id,
         ARRAY(
           SELECT mi.name FROM public.order_items oi JOIN public.menu_items mi ON mi.id = oi.menu_item_id
           WHERE oi.order_id = l.id ORDER BY oi.total_price DESC LIMIT 2
         )
  FROM last l
  JOIN auth.users u ON u.id = l.user_id
  JOIN public.profiles p ON p.id = l.user_id
  WHERE l.created_at < now() - interval '21 days'
    AND l.created_at > now() - interval '180 days'
    AND NOT p.email_opt_out
    AND (p.winback_emailed_at IS NULL OR p.winback_emailed_at < l.created_at)
    AND u.email IS NOT NULL AND u.email !~* '@alpaninos\.local$' AND u.email_confirmed_at IS NOT NULL
    AND NOT COALESCE(u.is_anonymous, false)
    AND NOT EXISTS (SELECT 1 FROM public.users s WHERE s.id = l.user_id AND s.role IN ('staff', 'admin'))
  ORDER BY l.created_at DESC
  LIMIT p_limit;
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.mark_winback_sent(p_user UUID)
RETURNS VOID AS $$
  UPDATE public.profiles SET winback_emailed_at = now() WHERE id = p_user;
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.email_unsubscribe(p_user UUID)
RETURNS VOID AS $$
  UPDATE public.profiles SET email_opt_out = true WHERE id = p_user;
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public;

-- Only the server (send-winback, with the service role key) runs these.
REVOKE ALL ON FUNCTION public.winback_candidates(INT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mark_winback_sent(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.email_unsubscribe(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.winback_candidates(INT) TO service_role;
GRANT EXECUTE ON FUNCTION public.mark_winback_sent(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.email_unsubscribe(UUID) TO service_role;

-- Every day at 20:17 UTC (3:17 PM in winter, 4:17 PM in summer, Ontario):
-- before dinner. Where pg_cron and pg_net are available (on Supabase).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron')
     AND EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'net') THEN
    CREATE EXTENSION IF NOT EXISTS pg_cron;
    PERFORM cron.schedule(
      'winback-emails',
      '17 20 * * *',
      $cmd$
        SELECT net.http_post(
          url := 'https://wyiubpjcnzglndapsctu.supabase.co/functions/v1/send-winback',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-winback-key', (SELECT value FROM public.app_secrets WHERE name = 'winback_key')
          ),
          body := '{}'::jsonb,
          timeout_milliseconds := 60000
        );
      $cmd$
    );
  ELSE
    RAISE NOTICE 'pg_cron or pg_net is not available: the daily "we miss you" run is not scheduled.';
  END IF;
END $$;
