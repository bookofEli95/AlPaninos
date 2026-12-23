-- Store controls on the staff page: pause online orders for a while, close
-- early today, and set days with their own hours (Christmas Day closed,
-- Christmas Eve 11 to 3) -- without touching the weekly hours.
--
-- Kept inside locations.hours, next to the weekdays, so everything that
-- already reads a store's hours gets them (and apps from before this just
-- ignore them -- the check below still stops their orders):
--
--   "special": {
--     "2026-12-25": { "closed": true, "note": "Christmas Day" },
--     "2026-12-24": { "open": "11:00", "close": "15:00", "note": "Christmas Eve" }
--   },
--   "paused_until": "2026-12-23T23:30:00Z"

-- A store's hours on a date: its own hours for that date if it has them,
-- otherwise the weekday's. NULL = closed.
CREATE OR REPLACE FUNCTION public.store_hours_on(p_hours JSONB, p_date DATE)
RETURNS JSONB AS $$
  SELECT CASE
    WHEN jsonb_typeof(d.special) = 'object' THEN
      CASE WHEN d.special ->> 'closed' = 'true' OR d.special ->> 'open' IS NULL OR d.special ->> 'close' IS NULL THEN NULL ELSE d.special END
    WHEN jsonb_typeof(d.weekday) = 'object' THEN d.weekday
  END
  FROM (
    SELECT p_hours -> 'special' -> to_char(p_date, 'YYYY-MM-DD') AS special,
           p_hours -> lower(to_char(p_date, 'FMday')) AS weekday
  ) d;
$$ LANGUAGE sql STABLE SET search_path = public;

-- Every order is checked against the store's hours as it's placed. Now
-- with the days above, and the pause: while paused, nothing for right now
-- or for a time before the pause ends (later times are fine). Catering has
-- its own times, so it's only held to the days with their own hours.
CREATE OR REPLACE FUNCTION public.check_order_within_hours()
RETURNS TRIGGER AS $$
DECLARE
  store_hours JSONB;
  target_local TIMESTAMP;
  day_hours JSONB;
  special JSONB;
  paused TIMESTAMPTZ;
  open_t TIME;
  close_t TIME;
BEGIN
  SELECT hours INTO store_hours FROM public.locations WHERE id = NEW.location_id;
  IF store_hours IS NULL OR jsonb_typeof(store_hours) <> 'object' THEN
    RETURN NEW;
  END IF;

  target_local := COALESCE(NEW.requested_ready_at, now()) AT TIME ZONE 'America/Toronto';
  day_hours := public.store_hours_on(store_hours, target_local::date);
  special := store_hours -> 'special' -> to_char(target_local, 'YYYY-MM-DD');

  IF NEW.is_catering THEN
    IF NEW.requested_ready_at IS NULL OR special IS NULL OR jsonb_typeof(special) <> 'object' THEN
      RETURN NEW;
    END IF;
    IF day_hours IS NULL THEN
      RAISE EXCEPTION 'The store is closed on %. Please choose another day.', to_char(target_local, 'FMMonth FMDD');
    END IF;
    IF target_local::time < (day_hours ->> 'open')::time OR target_local::time > (day_hours ->> 'close')::time THEN
      RAISE EXCEPTION 'The store has shorter hours on %. Please choose another time.', to_char(target_local, 'FMMonth FMDD');
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.requested_ready_at IS NOT NULL AND NEW.requested_ready_at < now() - INTERVAL '10 minutes' THEN
    RAISE EXCEPTION 'That pickup time has already passed. Please choose another time.';
  END IF;

  IF day_hours IS NULL THEN
    IF NEW.requested_ready_at IS NULL THEN
      RAISE EXCEPTION 'We''re closed right now. Please choose a time when the store is open to order ahead.';
    END IF;
    RAISE EXCEPTION 'The store is closed at that time. Please choose another time.';
  END IF;

  open_t := (day_hours ->> 'open')::TIME;
  close_t := (day_hours ->> 'close')::TIME;

  IF NEW.requested_ready_at IS NULL THEN
    IF target_local::TIME < open_t OR target_local::TIME >= close_t THEN
      RAISE EXCEPTION 'We''re closed right now. Please choose a time when the store is open to order ahead.';
    END IF;
  ELSIF target_local::TIME < open_t OR target_local::TIME > close_t THEN
    RAISE EXCEPTION 'The store is closed at that time. Please choose another time.';
  END IF;

  paused := (store_hours ->> 'paused_until')::timestamptz;
  IF paused > now() AND COALESCE(NEW.requested_ready_at, now()) < paused THEN
    RAISE EXCEPTION 'We''re catching up on orders, so new ones are paused until %. Please choose a later time.',
      to_char(paused AT TIME ZONE 'America/Toronto', 'FMHH12:MI AM');
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

-- Staff: pause online orders for some minutes, or (0) start taking them
-- again. Returns the store's hours as they now are.
CREATE OR REPLACE FUNCTION public.set_store_pause(p_location UUID, p_minutes INT)
RETURNS JSONB AS $$
DECLARE
  v_hours JSONB;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Only staff can pause orders.';
  END IF;
  IF p_minutes IS NULL OR p_minutes < 0 OR p_minutes > 720 THEN
    RAISE EXCEPTION 'Choose how long to pause for.';
  END IF;
  UPDATE public.locations
  SET hours = CASE
    WHEN p_minutes = 0 THEN hours - 'paused_until'
    ELSE hours || jsonb_build_object('paused_until', to_char((now() + make_interval(mins => p_minutes)) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
  END
  WHERE id = p_location AND jsonb_typeof(hours) = 'object'
  RETURNING hours INTO v_hours;
  IF v_hours IS NULL THEN
    RAISE EXCEPTION 'That store has no hours set up.';
  END IF;
  RETURN v_hours;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Staff: a date closed, with its own hours, or back to normal. Returns the
-- store's hours, and how many open orders are already booked for a time
-- that day when the store won't be open (someone has to call them).
CREATE OR REPLACE FUNCTION public.set_store_day(
  p_location UUID, p_date DATE, p_kind TEXT, p_open TEXT DEFAULT NULL, p_close TEXT DEFAULT NULL, p_note TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
  v_today DATE := (now() AT TIME ZONE 'America/Toronto')::date;
  v_key TEXT := to_char(p_date, 'YYYY-MM-DD');
  v_note JSONB := CASE WHEN NULLIF(trim(p_note), '') IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('note', left(trim(p_note), 60)) END;
  v_hours JSONB;
  v_special JSONB;
  v_day JSONB;
  v_booked INT;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Only staff can change the store''s hours.';
  END IF;
  IF p_date IS NULL OR p_date < v_today OR p_date > v_today + 400 THEN
    RAISE EXCEPTION 'Choose a date from today on.';
  END IF;
  SELECT hours INTO v_hours FROM public.locations WHERE id = p_location FOR UPDATE;
  IF v_hours IS NULL OR jsonb_typeof(v_hours) <> 'object' THEN
    RAISE EXCEPTION 'That store has no hours set up.';
  END IF;

  -- Days that have passed are dropped along the way.
  SELECT COALESCE(jsonb_object_agg(key, value), '{}'::jsonb) INTO v_special
  FROM jsonb_each(CASE WHEN jsonb_typeof(v_hours -> 'special') = 'object' THEN v_hours -> 'special' ELSE '{}'::jsonb END)
  WHERE key >= to_char(v_today, 'YYYY-MM-DD') AND key <> v_key;

  IF p_kind = 'closed' THEN
    v_special := v_special || jsonb_build_object(v_key, jsonb_build_object('closed', true) || v_note);
  ELSIF p_kind = 'hours' THEN
    IF COALESCE(p_open, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' OR COALESCE(p_close, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN
      RAISE EXCEPTION 'Choose the opening and closing times.';
    END IF;
    IF p_close <= p_open THEN
      RAISE EXCEPTION 'The closing time has to be after the opening time.';
    END IF;
    v_special := v_special || jsonb_build_object(v_key, jsonb_build_object('open', p_open, 'close', p_close) || v_note);
  ELSIF p_kind <> 'normal' OR p_kind IS NULL THEN
    RAISE EXCEPTION 'Choose closed, special hours, or normal hours.';
  END IF;

  v_hours := (v_hours - 'special') || CASE WHEN v_special = '{}'::jsonb THEN '{}'::jsonb ELSE jsonb_build_object('special', v_special) END;
  UPDATE public.locations SET hours = v_hours WHERE id = p_location;

  v_day := public.store_hours_on(v_hours, p_date);
  SELECT COUNT(*) INTO v_booked
  FROM public.orders o
  WHERE o.location_id = p_location
    AND o.status IN ('received', 'preparing')
    AND o.payment_status NOT IN ('awaiting', 'charging')
    AND o.requested_ready_at > now()
    AND (o.requested_ready_at AT TIME ZONE 'America/Toronto')::date = p_date
    AND (v_day IS NULL
      OR (o.requested_ready_at AT TIME ZONE 'America/Toronto')::time < (v_day ->> 'open')::time
      OR (o.requested_ready_at AT TIME ZONE 'America/Toronto')::time > (v_day ->> 'close')::time);
  RETURN jsonb_build_object('hours', v_hours, 'booked', v_booked);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.set_store_pause(UUID, INT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_store_day(UUID, DATE, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_store_pause(UUID, INT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_store_day(UUID, DATE, TEXT, TEXT, TEXT, TEXT) TO authenticated;
