-- One-time deals: once per phone number, as well as once per account.
--
-- A one-time deal (promotions.single_use, the default) could already be
-- used only once per account (place_order) -- but a guest with a new email
-- address is a new account. Now an order also can't use a one-time deal
-- that another order with the same phone number already used. Cancelled
-- orders don't count (that customer never got the deal).
-- Only the shared deals everyone can use: a customer's own codes (rewards,
-- birthday, a friend's code) are theirs alone anyway.

-- A phone number as its digits, with a North American number's leading 1
-- dropped: "+1 (519) 555-0142", "519-555-0142" and "+15195550142" are all
-- "5195550142".
CREATE OR REPLACE FUNCTION public.phone_key(phone TEXT)
RETURNS TEXT AS $$
  SELECT CASE WHEN length(d) = 11 AND left(d, 1) = '1' THEN right(d, 10) ELSE NULLIF(d, '') END
  FROM (SELECT regexp_replace(COALESCE(phone, ''), '[^0-9]', '', 'g') AS d) AS digits;
$$ LANGUAGE sql IMMUTABLE SET search_path = public;
REVOKE ALL ON FUNCTION public.phone_key(TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.check_deal_once_per_phone()
RETURNS TRIGGER AS $$
DECLARE
  v_code TEXT;
  v_phone TEXT := public.phone_key(NEW.customer_phone);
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

  IF EXISTS (
    SELECT 1 FROM public.orders o
    WHERE lower(o.promo_code) = lower(v_code)
      AND o.status IS DISTINCT FROM 'cancelled'
      AND public.phone_key(o.customer_phone) = v_phone
  ) THEN
    RAISE EXCEPTION 'The code % has already been used with this phone number. Remove it and try again.', v_code;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.check_deal_once_per_phone() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_order_deal_once_per_phone ON public.orders;
CREATE TRIGGER on_order_deal_once_per_phone
  BEFORE INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.check_deal_once_per_phone();

-- Finding the orders that used a deal, quickly.
CREATE INDEX IF NOT EXISTS orders_promo_code_idx ON public.orders (lower(promo_code)) WHERE promo_code IS NOT NULL;
