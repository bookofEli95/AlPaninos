-- The PaninoPoints rewards, new list:
--     300  Free Drink (the database's "Free Beverage")   -- unchanged
--     800  Free Dessert: Al's Seasonal Cheesecake or Al's Tiramisu (the
--          Desserts section, sauces_and_desserts)
--   1,000  Free Specialty Fries: Greek, Philly, Fries N Gravy, Pulled Pork
--          or Jalapeño Popper Fries
--   2,000  Free Mob Item: any sandwich from The Mob
-- The 150-point Free Dip, the 600-point Free Specialty Side and the
-- 1,200-point Free Signature Sandwich are gone.
--
-- Rewards already redeemed keep working: they're codes in promotions, and
-- this doesn't touch them. Only what points buy from now on changes.
--
-- The old tiers' names ('dip', 'specialty_side', 'sandwich') are refused
-- rather than mapped onto the new ones: an app that hasn't been updated
-- still shows "Free Signature Sandwich, 1,200 points", and charging 2,000
-- for it would take more than it said.

CREATE OR REPLACE FUNCTION public.redeem_points_reward(p_tier TEXT)
RETURNS jsonb AS $$
DECLARE
  uid UUID := auth.uid();
  current_points INT;
  cost INT;
  reward_title TEXT;
  reward_category_name TEXT;
  reward_item_patterns TEXT[];
  reward_max_discount NUMERIC;
  new_code TEXT;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF p_tier = 'beverage' THEN
    cost := 300; reward_title := 'Free Beverage';
    reward_category_name := 'Drinks'; reward_item_patterns := NULL; reward_max_discount := 5.00;
  ELSIF p_tier = 'dessert' THEN
    cost := 800; reward_title := 'Free Dessert';
    reward_category_name := 'Desserts';
    -- The cheesecake changes with the seasons: whatever cheesecake and
    -- tiramisu the menu has when it's redeemed, plus the names they've had.
    SELECT array_agg(DISTINCT n) INTO reward_item_patterns FROM (
      SELECT trim(m.name) AS n
      FROM public.menu_items m JOIN public.menu_categories c ON c.id = m.category_id
      WHERE c.name = 'Desserts' AND NOT m.is_catering
        AND (m.name ILIKE '%cheesecake%' OR m.name ILIKE '%tiramisu%')
      UNION
      SELECT unnest(ARRAY['Al''s Seasonal Cheesecake', 'Al''s Toasted Coconut Cheesecake', 'Al''s Tiramisu'])
    ) names;
    reward_max_discount := 12.00;
  ELSIF p_tier = 'specialty_fries' THEN
    cost := 1000; reward_title := 'Free Specialty Fries';
    reward_category_name := 'Sides';
    reward_item_patterns := ARRAY['Greek Fries', 'Philly Fries', 'Fries N Gravy', 'Pulled Pork Fries', 'Jalapeño Popper Fries'];
    reward_max_discount := 20.00;
  ELSIF p_tier = 'mob_item' THEN
    cost := 2000; reward_title := 'Free Mob Item';
    reward_category_name := 'The Mob'; reward_item_patterns := NULL; reward_max_discount := 25.00;
  ELSIF p_tier IN ('dip', 'specialty_side', 'sandwich') THEN
    RAISE EXCEPTION 'The rewards have changed. Update the app to see the new ones.';
  ELSE
    RAISE EXCEPTION 'Unknown reward tier: %', p_tier;
  END IF;

  SELECT panino_points INTO current_points FROM public.profiles WHERE id = uid FOR UPDATE;
  IF current_points IS NULL OR current_points < cost THEN
    RAISE EXCEPTION 'Not enough points';
  END IF;

  new_code := 'PTS' || upper(substr(md5(uid::text || clock_timestamp()::text), 1, 6));

  INSERT INTO public.promotions (
    user_id, title, description, code, is_active,
    discount_percent, category_name, item_name_patterns, max_discount_amount
  ) VALUES (
    uid, reward_title, 'Redeemed with PaninoPoints.', new_code, true,
    100, reward_category_name, reward_item_patterns, reward_max_discount
  );

  UPDATE public.profiles SET panino_points = panino_points - cost WHERE id = uid;

  RETURN jsonb_build_object('title', reward_title, 'code', new_code, 'pointsSpent', cost);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
