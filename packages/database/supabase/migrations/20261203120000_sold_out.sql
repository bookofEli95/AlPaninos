-- "Sold out today", from the staff page.
--
-- Staff tap an item (Spicy Rossco) or an add-on (Add Bacon, on every item
-- that has it) sold out at their store. It stays on the menu, greyed out
-- as "Sold out today", can't be ordered, and comes back on its own at 4 AM
-- (the stores' clock) -- or sooner, when staff tap it back on.
--
-- sold_out_until: when it's back; sold out while it's in the future. (A
-- menu item's is_available still takes it off the menu altogether.)

ALTER TABLE public.menu_items ADD COLUMN IF NOT EXISTS sold_out_until TIMESTAMPTZ;
ALTER TABLE public.modifier_options ADD COLUMN IF NOT EXISTS sold_out_until TIMESTAMPTZ;

-- The next 4 AM on the stores' clock: when "today" is over.
CREATE OR REPLACE FUNCTION public.end_of_store_day()
RETURNS TIMESTAMPTZ AS $$
  SELECT (date_trunc('day', (now() AT TIME ZONE 'America/Toronto') - interval '4 hours') + interval '1 day 4 hours') AT TIME ZONE 'America/Toronto';
$$ LANGUAGE sql STABLE SET search_path = public;

-- Staff: an item (p_item), or an add-on by its name on every item at the
-- store (p_option_name), sold out for today -- or back (p_sold_out false).
-- Returns how many were changed.
CREATE OR REPLACE FUNCTION public.set_sold_out(p_location UUID, p_sold_out BOOLEAN, p_item UUID DEFAULT NULL, p_option_name TEXT DEFAULT NULL)
RETURNS INT AS $$
DECLARE
  v_until TIMESTAMPTZ := CASE WHEN p_sold_out THEN public.end_of_store_day() END;
  n INT;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Only staff can change what''s sold out.';
  END IF;
  IF p_item IS NOT NULL THEN
    UPDATE public.menu_items SET sold_out_until = v_until
    WHERE id = p_item AND location_id = p_location;
  ELSIF p_option_name IS NOT NULL THEN
    UPDATE public.modifier_options o SET sold_out_until = v_until
    FROM public.modifier_groups g, public.menu_items mi
    WHERE o.group_id = g.id AND g.menu_item_id = mi.id
      AND mi.location_id = p_location AND NOT COALESCE(mi.is_catering, false)
      AND lower(trim(o.name)) = lower(trim(p_option_name));
  ELSE
    RAISE EXCEPTION 'Choose an item or an add-on.';
  END IF;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.set_sold_out(UUID, BOOLEAN, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_sold_out(UUID, BOOLEAN, UUID, TEXT) TO authenticated;

-- An order can't take what's sold out (whatever sends it: an open page
-- from before it sold out, an old app). The message goes to the customer.
CREATE OR REPLACE FUNCTION public.check_item_not_sold_out()
RETURNS TRIGGER AS $$
DECLARE
  v_name TEXT;
BEGIN
  SELECT name INTO v_name FROM public.menu_items WHERE id = NEW.menu_item_id AND sold_out_until > now();
  IF v_name IS NOT NULL THEN
    RAISE EXCEPTION '% is sold out today. Please remove it and try again.', v_name;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

DROP TRIGGER IF EXISTS on_order_item_sold_out ON public.order_items;
CREATE TRIGGER on_order_item_sold_out
  BEFORE INSERT ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.check_item_not_sold_out();

CREATE OR REPLACE FUNCTION public.check_option_not_sold_out()
RETURNS TRIGGER AS $$
DECLARE
  v_name TEXT;
BEGIN
  SELECT name INTO v_name FROM public.modifier_options WHERE id = NEW.modifier_option_id AND sold_out_until > now();
  IF v_name IS NOT NULL THEN
    RAISE EXCEPTION '% is sold out today. Please edit your order to take it off and try again.', v_name;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

DROP TRIGGER IF EXISTS on_order_option_sold_out ON public.order_item_modifiers;
CREATE TRIGGER on_order_option_sold_out
  BEFORE INSERT ON public.order_item_modifiers
  FOR EACH ROW EXECUTE FUNCTION public.check_option_not_sold_out();
