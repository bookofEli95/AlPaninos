-- The catering menu as on the store's printed catering insert
-- (AP-CateringInsertPage-v1, the PDF on the catering page):
--   * Al Panino's Classic Luncheon $19 a person; sandwiches only $17;
--   * premium dessert upgrade +$4 a person (was +$2.50); premium salad +$4;
--   * premium salads: Caesar, Berry & Goat Cheese, Al Panino's Famous Hot
--     Potato -- coleslaw and pasta salad come off;
--   * Pasta Alla Al: penne or rotini -- rigatoni comes off;
--   * Build-A-Panino: no more "pick 2 meats" for the sub;
--   * each package's description as on the insert ("Al's" stays
--     "Al Panino's", as on the rest of the site); "The Napoleon" spelled
--     like the insert.
-- Every store's catering packages. An option a past order used can't be
-- removed (the order keeps it), so only unused ones come off.

-- 1. Prices ---------------------------------------------------------------
UPDATE public.menu_items SET base_price = 19.00
WHERE is_catering AND per_person AND name = 'Al Panino''s Classic Luncheon';

-- Sandwiches only: $17 a person.
UPDATE public.modifier_options o SET price_adjustment = -2.00
FROM public.modifier_groups g, public.menu_items mi
WHERE o.group_id = g.id AND g.menu_item_id = mi.id
  AND mi.is_catering AND mi.per_person AND mi.name = 'Al Panino''s Classic Luncheon'
  AND g.name = 'Package' AND o.name = 'Sandwiches only';

-- Premium desserts and salads: +$4 a person.
UPDATE public.modifier_options o SET price_adjustment = 4.00
FROM public.modifier_groups g, public.menu_items mi
WHERE o.group_id = g.id AND g.menu_item_id = mi.id
  AND mi.is_catering AND mi.per_person
  AND g.name IN ('Dessert', 'Salad') AND o.price_adjustment > 0;

-- 2. What's on offer -----------------------------------------------------
DELETE FROM public.modifier_options o
USING public.modifier_groups g, public.menu_items mi
WHERE o.group_id = g.id AND g.menu_item_id = mi.id
  AND mi.is_catering AND mi.per_person
  AND ((g.name = 'Salad' AND o.name IN ('Coleslaw', 'Pasta Salad'))
    OR (g.name = 'Pasta' AND o.name = 'Rigatoni'))
  AND NOT EXISTS (SELECT 1 FROM public.order_item_modifiers m WHERE m.modifier_option_id = o.id);

-- Build-A-Panino's "The Chooch meats (pick 2)" choice comes off: deleted
-- where no order used it, otherwise just unhooked from the package (past
-- orders keep what they picked).
DELETE FROM public.modifier_groups g
USING public.menu_items mi
WHERE g.menu_item_id = mi.id AND mi.is_catering AND mi.per_person AND mi.name = 'Build-A-Panino'
  AND g.name LIKE 'The Chooch meats%'
  AND NOT EXISTS (
    SELECT 1 FROM public.order_item_modifiers m JOIN public.modifier_options o ON o.id = m.modifier_option_id
    WHERE o.group_id = g.id
  );
UPDATE public.modifier_groups g SET menu_item_id = NULL
FROM public.menu_items mi
WHERE g.menu_item_id = mi.id AND mi.is_catering AND mi.per_person AND mi.name = 'Build-A-Panino'
  AND g.name LIKE 'The Chooch meats%';

UPDATE public.modifier_options o SET name = 'The Napoleon'
FROM public.modifier_groups g, public.menu_items mi
WHERE o.group_id = g.id AND g.menu_item_id = mi.id
  AND mi.is_catering AND mi.per_person AND o.name = 'The Napolean';

-- 3. Descriptions ---------------------------------------------------------
UPDATE public.menu_items AS mi SET description = d.description
FROM (VALUES
  ('Al Panino''s Classic Luncheon',
   'An assorted sandwich platter of our most popular sandwiches, with Al Panino''s seasonal salad and fresh baked cookies, or upgrade to Al Panino''s premium dessert. Sandwiches only $17 per person.'),
  ('Build-A-Panino',
   'Build your own sandwiches or Greek pitas: Al Panino''s meatball, chicken parm and sub, and gyro or chicken souvlaki pitas, on pre-sliced focaccia or hoagies with the fixings on the side, Al Panino''s seasonal salad and fresh baked cookies, or upgrade to Al Panino''s premium dessert.'),
  ('Al Panino''s Taco Bar',
   'Build your own tacos: Baja chicken and taco-seasoned ground beef with flour tortillas, shredded iceberg lettuce, diced tomato, red onion, pico de gallo, guacamole, shredded cheese, sour cream and salsa, and refried beans, with citrus salad and fresh baked cookies, or upgrade to Al Panino''s premium dessert.'),
  ('Al Panino''s Texas Feast',
   'Al Panino''s BBQ: smoked ancho chile pulled pork with pre-sliced Cajun-seasoned focaccia, hot sauce, smoky BBQ sauce and coleslaw, Al Panino''s famous potato salad, southern baked beans and fresh baked cookies, or upgrade to Al Panino''s premium dessert.'),
  ('Pasta Alla Al',
   'Al Panino''s Italian catering: your choice of pasta (penne or rotini), sauce (marinara or blush) and meat (meatballs or grilled chicken), with grated and shredded Parmigiano Reggiano, garlic butter focaccia, Caesar salad and fresh baked cookies, or upgrade to Al Panino''s premium dessert.'),
  ('Al Panopolous',
   'Classic Greek style: 8 oz Greek-marinated chicken souvlaki, Greek salad, feta and burnt lemon oil, Mediterranean rice, lemon roasted potatoes, Mediterranean focaccia and grilled pita, tzatziki and tirokafteri (spicy roasted red pepper feta dip), and honey and pistachio Greek yogurt.')
) AS d(name, description)
WHERE mi.is_catering AND mi.per_person AND mi.name = d.name;
