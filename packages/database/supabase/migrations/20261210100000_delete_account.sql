-- Deleting an account, as Apple and Google require: from the app's Edit
-- Profile screen or the website's account page (and /account/delete, the
-- link Google Play shows). Both call the delete-account Edge Function,
-- which checks who's asking, runs prepare_account_deletion() below, then
-- removes the sign-in itself through Supabase's admin API. The profile,
-- points, rewards, challenges, favourites, saved addresses and phones for
-- notifications go with it (they all cascade from the account).
--
-- Past orders stay in the store's sales records, but without who placed
-- them: no name, email, address, company, notes or account. The phone
-- number is swapped for a one-way fingerprint, keyed with a secret only the
-- database knows, so a one-time deal still can't be used again with that
-- number, but the number itself is gone.

-- The fingerprint's key (row level security on, no policies).
CREATE TABLE IF NOT EXISTS public.app_secrets (
  name TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
ALTER TABLE public.app_secrets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_secrets FROM anon, authenticated;
INSERT INTO public.app_secrets (name, value)
VALUES ('erase_key', md5(random()::text || clock_timestamp()::text) || md5(random()::text || clock_timestamp()::text))
ON CONFLICT (name) DO NOTHING;

-- "erased:<fingerprint>" for a phone number (NULL for none).
CREATE OR REPLACE FUNCTION public.erased_phone(phone TEXT)
RETURNS TEXT AS $$
  SELECT CASE WHEN public.phone_key(phone) IS NULL THEN NULL
    ELSE 'erased:' || md5((SELECT value FROM public.app_secrets WHERE name = 'erase_key') || public.phone_key(phone))
  END;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.erased_phone(TEXT) FROM PUBLIC, anon, authenticated;

-- Run by the delete-account function (service role only) just before it
-- removes the account. Says no, in words the customer sees, to a staff
-- account or while an order is still on the go.
CREATE OR REPLACE FUNCTION public.prepare_account_deletion(p_user UUID)
RETURNS VOID AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.users WHERE id = p_user AND role IN ('staff', 'admin')) THEN
    RAISE EXCEPTION 'Staff accounts can''t be deleted here. Please ask the owner to remove it.';
  END IF;

  -- An order still to be made or picked up (a catering order booked ahead
  -- counts until its day), or a card payment still being checked.
  IF EXISTS (
    SELECT 1 FROM public.orders
    WHERE user_id = p_user
      AND (
        (status IN ('received', 'preparing', 'ready', 'out_for_delivery')
          AND COALESCE(requested_ready_at, created_at) > now() - INTERVAL '2 days')
        OR payment_status = 'charging'
      )
  ) THEN
    RAISE EXCEPTION 'You have an order on the go. You can delete your account once it''s picked up, or call the store to cancel it.';
  END IF;

  UPDATE public.orders
  SET customer_name = NULL,
      customer_email = NULL,
      customer_phone = CASE WHEN customer_phone LIKE 'erased:%' THEN customer_phone ELSE public.erased_phone(customer_phone) END,
      delivery_address = NULL,
      catering_company = NULL,
      catering_notes = NULL,
      po_number = NULL,
      invoice_email = NULL,
      notify_email = false,
      notify_sms = false
  WHERE user_id = p_user;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.prepare_account_deletion(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_account_deletion(UUID) TO service_role;

-- One-time deals, once per phone number (the deal_once_per_phone
-- migration): a deleted account's orders count too, by their fingerprint.
CREATE OR REPLACE FUNCTION public.check_deal_once_per_phone()
RETURNS TRIGGER AS $$
DECLARE
  v_code TEXT;
  v_phone TEXT := public.phone_key(NEW.customer_phone);
  v_erased TEXT;
BEGIN
  IF NEW.promo_code IS NULL OR v_phone IS NULL OR length(v_phone) < 7 THEN
    RETURN NEW;
  END IF;

  -- A shared one-time deal? (Its code as the store wrote it.)
  SELECT code INTO v_code FROM public.promotions
  WHERE lower(code) = lower(NEW.promo_code) AND user_id IS NULL AND COALESCE(single_use, true)
  LIMIT 1;
  IF v_code IS NULL THEN
    RETURN NEW;
  END IF;

  -- Two orders with the same number and deal arriving at once take turns.
  PERFORM pg_advisory_xact_lock(hashtext('deal-phone:' || lower(v_code) || ':' || v_phone));

  v_erased := public.erased_phone(v_phone);
  IF EXISTS (
    SELECT 1 FROM public.orders o
    WHERE lower(o.promo_code) = lower(v_code)
      AND o.status IS DISTINCT FROM 'cancelled'
      AND CASE WHEN o.customer_phone LIKE 'erased:%' THEN o.customer_phone = v_erased
               ELSE public.phone_key(o.customer_phone) = v_phone END
  ) THEN
    RAISE EXCEPTION 'The code % has already been used with this phone number. Remove it and try again.', v_code;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.check_deal_once_per_phone() FROM PUBLIC, anon, authenticated;
