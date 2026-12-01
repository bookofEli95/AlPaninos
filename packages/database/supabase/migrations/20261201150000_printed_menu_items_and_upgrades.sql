-- Items and upgrades from the store's printed takeout menu
-- (AP-PrintedMenu-v1) that the website didn't have, at every store:
--   * Spicy Rossco ($17) and California Cohen ($18) in The Mob,
--     Jalapeño Popper Fries ($15) in Sides, Side Gravy ($3) in Extras
--     (photos to come); the two sandwiches can sub halal beef bacon ($2);
--   * "Upgrade Your Focaccia": jalapeño cheddar or three cheese focaccia,
--     +$1, on every sandwich served on focaccia;
--   * sub provolone ($2) on The Chooch and Cousin Nicky;
--   * Greek Salad: add grilled chicken or crispy chicken (cutlet), +$5;
--   * the combos' side: Fries & Pop (Al's Combo) can be a side Caesar or the
--     seasonal soup instead of fries; Special Fries & Pop (Mr. Panino Combo)
--     can be Al's hot potato salad;
--   * "NONOS with Gyro" is now "Robert Degyro", as on the printed menu.
-- Safe to run again: nothing is added twice.

-- 1. New items -------------------------------------------------------------
-- (One category per store: if a store has two with the same name, the one
-- with the most items.)
INSERT INTO public.menu_items (location_id, category_id, name, description, base_price)
SELECT DISTINCT ON (c.location_id, n.name) c.location_id, c.id, n.name, n.description, n.price
FROM (VALUES
  ('The Mob', 'Spicy Rossco', 'Chicken cutlet, spicy Caesar dressing, bacon and shaved parmesan. Served on a pita.', 17.00),
  ('The Mob', 'California Cohen', 'Grilled chicken breast, smokey BBQ sauce, Swiss cheese, dusted onion, tomato, bacon, guacamole and iceberg lettuce. Served on focaccia.', 18.00),
  ('Sides', 'Jalapeño Popper Fries', NULL, 15.00),
  ('Extras', 'Side Gravy', NULL, 3.00)
) AS n(category, name, description, price)
JOIN public.menu_categories c ON c.name = n.category AND NOT c.is_catering
WHERE NOT EXISTS (
  SELECT 1 FROM public.menu_items mi WHERE mi.location_id = c.location_id AND lower(mi.name) = lower(n.name)
)
ORDER BY c.location_id, n.name, (SELECT count(*) FROM public.menu_items x WHERE x.category_id = c.id) DESC, c.sort_order, c.created_at;

-- Sub halal beef bacon on the two new bacon sandwiches, in an "Options"
-- group like the other sandwiches'.
INSERT INTO public.modifier_groups (menu_item_id, name, is_required, min_selections, max_selections, sort_order)
SELECT mi.id, 'Options', false, 0,
  COALESCE((SELECT g2.max_selections FROM public.modifier_groups g2 JOIN public.menu_items m2 ON m2.id = g2.menu_item_id
            WHERE m2.location_id = mi.location_id AND m2.name = 'Spicy Spyro' AND g2.name = 'Options' LIMIT 1), 10),
  0
FROM public.menu_items mi
WHERE NOT mi.is_catering AND mi.name IN ('Spicy Rossco', 'California Cohen')
  AND NOT EXISTS (SELECT 1 FROM public.modifier_groups g WHERE g.menu_item_id = mi.id AND g.name = 'Options');

-- 2. Options added to existing groups ---------------------------------------
INSERT INTO public.modifier_options (group_id, name, price_adjustment, sort_order)
SELECT g.id, n.option, n.price,
  COALESCE((SELECT max(x.sort_order) + 1 FROM public.modifier_options x WHERE x.group_id = g.id), 0) + n.sort
FROM (VALUES
  ('Spicy Rossco', 'Options', 'Sub For Halal Beef Bacon', 2.00, 0),
  ('California Cohen', 'Options', 'Sub For Halal Beef Bacon', 2.00, 0),
  ('The Chooch', 'Options', 'Sub For Provolone', 2.00, 0),
  ('Cousin Nicky', 'Options', 'Sub For Provolone', 2.00, 0),
  ('Greek Salad', 'Options', 'Add Grilled Chicken', 5.00, 0),
  ('Greek Salad', 'Options', 'Add Crispy Chicken', 5.00, 1),
  ('Fries & Pop', 'Choose Your Fries', 'Side Caesar Salad', 0.00, 0),
  ('Fries & Pop', 'Choose Your Fries', 'Seasonal Soup', 0.00, 1),
  ('Special Fries & Pop', 'Choose Your Fries', 'Al''s Hot Potato Salad', 0.00, 0)
) AS n(item, grp, option, price, sort)
JOIN public.menu_items mi ON mi.name = n.item AND NOT mi.is_catering
JOIN public.modifier_groups g ON g.menu_item_id = mi.id AND g.name IN (n.grp, 'Choose Your Side') AND g.parent_option_id IS NULL
WHERE NOT EXISTS (SELECT 1 FROM public.modifier_options x WHERE x.group_id = g.id AND lower(x.name) = lower(n.option));

-- The combos' choice isn't only fries any more.
UPDATE public.modifier_groups g SET name = 'Choose Your Side'
FROM public.menu_items mi
WHERE g.menu_item_id = mi.id AND NOT mi.is_catering
  AND mi.name IN ('Fries & Pop', 'Special Fries & Pop') AND g.name = 'Choose Your Fries';

-- 3. Upgrade your focaccia (+$1), on every sandwich served on focaccia ----
INSERT INTO public.modifier_groups (menu_item_id, name, is_required, min_selections, max_selections, sort_order)
SELECT mi.id, 'Upgrade Your Focaccia', false, 0, 1, 90
FROM public.menu_items mi
WHERE NOT mi.is_catering
  AND mi.name IN (
    'Fat Tony', 'Patty Two Times', 'Little John', 'The Bambino', 'Hi Bubba', 'Cousin Nicky', 'The CLEMENZA',
    'Spicy Spyro', 'Julius Caesar', 'VIRGIN MARY', 'The Capone', 'The Bear', 'The Napolean', 'Alfie',
    'The Rothstein', 'Soprano', 'The Barber', 'The Butcher', 'The Accountant', 'Lucky Looch',
    'My Cousin Vinny', 'California Cohen'
  )
  AND NOT EXISTS (SELECT 1 FROM public.modifier_groups g WHERE g.menu_item_id = mi.id AND g.name = 'Upgrade Your Focaccia');

INSERT INTO public.modifier_options (group_id, name, price_adjustment, sort_order)
SELECT g.id, o.name, 1.00, o.sort
FROM public.modifier_groups g
JOIN public.menu_items mi ON mi.id = g.menu_item_id
CROSS JOIN (VALUES ('Jalapeño Cheddar Focaccia', 0), ('Three Cheese Focaccia', 1)) AS o(name, sort)
WHERE g.name = 'Upgrade Your Focaccia' AND NOT mi.is_catering
  -- My Cousin Vinny already comes on jalapeño cheddar focaccia, and The
  -- Clemenza is a three cheese focaccia grilled cheese.
  AND NOT (mi.name = 'My Cousin Vinny' AND o.name = 'Jalapeño Cheddar Focaccia')
  AND NOT (mi.name = 'The CLEMENZA' AND o.name = 'Three Cheese Focaccia')
  AND NOT EXISTS (SELECT 1 FROM public.modifier_options x WHERE x.group_id = g.id AND x.name = o.name);

-- 4. Robert Degyro ------------------------------------------------------------
UPDATE public.menu_items SET name = 'Robert Degyro'
WHERE NOT is_catering AND name = 'NONOS with Gyro';
