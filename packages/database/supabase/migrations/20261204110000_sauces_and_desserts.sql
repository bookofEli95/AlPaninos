-- The menu's last sections, at every store:
--   * Extras is now Sauces, without the word "Side" in front of each name
--     ("Side Garlic Aioli" is "Garlic Aioli"). Extra Cheese, Side Crispy
--     Chicken and Side Grilled Chicken come off the menu -- hidden
--     (is_available off), not deleted, since past orders point at them.
--   * A new Desserts section, between Drinks and Sauces, with the
--     cheesecake and the tiramisu moved over from Sides.
--   * Rewards already handed out for an extra (the old Free Dip) follow
--     the new names, so they still work.

DO $$
DECLARE
  loc RECORD;
  drinks_at INT;
  desserts_id UUID;
BEGIN
  FOR loc IN SELECT id FROM public.locations LOOP
    -- Where Drinks sits; Desserts goes right after it, then Sauces, and
    -- anything that was after Drinks moves down two (the secret and
    -- catering sections aren't part of the menu's order).
    SELECT max(sort_order) INTO drinks_at
    FROM public.menu_categories
    WHERE location_id = loc.id AND name = 'Drinks' AND NOT is_catering;
    CONTINUE WHEN drinks_at IS NULL;

    UPDATE public.menu_categories
    SET sort_order = sort_order + 2
    WHERE location_id = loc.id AND sort_order > drinks_at
      AND name NOT IN ('Extras', 'Sauces', 'Desserts')
      AND NOT is_catering AND NOT is_secret;

    -- Sauces.
    UPDATE public.menu_categories
    SET name = 'Sauces', sort_order = drinks_at + 2
    WHERE location_id = loc.id AND name IN ('Extras', 'Sauces') AND NOT is_catering;

    -- Desserts.
    SELECT id INTO desserts_id FROM public.menu_categories
    WHERE location_id = loc.id AND name = 'Desserts' AND NOT is_catering
    LIMIT 1;
    IF desserts_id IS NULL THEN
      INSERT INTO public.menu_categories (location_id, name, sort_order)
      VALUES (loc.id, 'Desserts', drinks_at + 1)
      RETURNING id INTO desserts_id;
    ELSE
      UPDATE public.menu_categories SET sort_order = drinks_at + 1 WHERE id = desserts_id;
    END IF;

    UPDATE public.menu_items mi
    SET category_id = desserts_id
    FROM public.menu_categories c
    WHERE c.id = mi.category_id AND c.location_id = loc.id
      AND c.name = 'Sides' AND NOT mi.is_catering
      AND (mi.name ILIKE '%cheesecake%' OR mi.name ILIKE '%tiramisu%');
  END LOOP;
END $$;

-- Off the menu.
UPDATE public.menu_items mi
SET is_available = false
FROM public.menu_categories c
WHERE c.id = mi.category_id AND c.name = 'Sauces'
  AND mi.name IN ('Extra Cheese', 'Side Crispy Chicken', 'Side Grilled Chicken', 'Crispy Chicken', 'Grilled Chicken');

-- No "Side" in front of the sauces' names.
UPDATE public.menu_items mi
SET name = regexp_replace(mi.name, '^\s*Side\s+', '', 'i')
FROM public.menu_categories c
WHERE c.id = mi.category_id AND c.name = 'Sauces' AND mi.name ~* '^\s*Side\s+';

-- Rewards already handed out for an extra (Free Dip) point at the new
-- section and names.
UPDATE public.promotions
SET category_name = 'Sauces',
    item_name_patterns = (
      SELECT array_agg(regexp_replace(p, '^\s*Side\s+', '', 'i'))
      FROM unnest(item_name_patterns) p
    )
WHERE category_name = 'Extras';
UPDATE public.promotions SET category_names = array_replace(category_names, 'Extras', 'Sauces')
WHERE 'Extras' = ANY(category_names);
UPDATE public.promotions SET unlock_category_names = array_replace(unlock_category_names, 'Extras', 'Sauces')
WHERE 'Extras' = ANY(unlock_category_names);

-- And any for a dessert alone (cheesecake or tiramisu) at the new section.
UPDATE public.promotions
SET category_name = 'Desserts'
WHERE category_name = 'Sides' AND COALESCE(cardinality(item_name_patterns), 0) > 0
  AND NOT EXISTS (
    SELECT 1 FROM unnest(item_name_patterns) p
    WHERE p NOT ILIKE '%cheesecake%' AND p NOT ILIKE '%tiramisu%'
  );
