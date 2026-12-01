-- Menu prices from the store's printed takeout menu (AP-PrintedMenu-v1,
-- 2026-01), at every store. Online prices were about 20% over the printed
-- menu; now they're the same. Only items on both the website and the
-- printed menu change (matched by the website's exact names, e.g.
-- "Diamond Jims" = Diamond Jim's, "NONOS with Gyro" = Robert Degyro), plus
-- drinks at the store's $2.00 and the combos at the printed menu's (Al's
-- Combo $5 = Fries & Pop, Mr. Panino Combo $8 = Special Fries & Pop).
-- Desserts and anything else not on the printed menu keep their prices.
-- Catering isn't touched (see catering_insert_menu).

UPDATE public.menu_items AS mi SET base_price = p.price
FROM (VALUES
  ('Beethoven Wrap', 16.00),
  ('The Blanco Wrap', 16.00),
  ('Uncle Sal Wrap', 18.00),
  ('Side Garlic Aioli', 2.00),
  ('Side Hot Sauce', 2.00),
  ('Side Paninos Fancy Sauce', 2.00),
  ('Side Tzatziki', 2.00),
  ('Caesar Salad', 12.00),
  ('Fries', 6.00),
  ('Fries N Gravy', 10.00),
  ('Greek Fries', 14.00),
  ('Greek Salad', 14.00),
  ('Philly Fries', 15.00),
  ('Pulled Pork Fries', 14.00),
  ('Alfie', 18.00),
  ('Barry Goldstein', 16.00),
  ('Big Al', 16.00),
  ('Castro', 18.00),
  ('Cousin Nicky', 18.00),
  ('Diamond Jims', 18.00),
  ('Fat Tony', 16.00),
  ('Hi Bubba', 16.00),
  ('Jimmy the Greek', 18.00),
  ('Julius Caesar', 17.00),
  ('La Madrina', 17.00),
  ('Little John', 19.00),
  ('Lucky Looch', 17.00),
  ('My Cousin Vinny', 17.00),
  ('NONOS with Chicken', 16.00),
  ('NONOS with Gyro', 16.00),
  ('Patty Two Times', 16.00),
  ('Soprano', 18.00),
  ('Spicy Spyro', 16.00),
  ('The Accountant', 17.00),
  ('The Balboa', 18.00),
  ('The Bambino', 17.00),
  ('The Barber', 16.00),
  ('The Bear', 19.00),
  ('The Butcher', 17.00),
  ('The Capone', 17.00),
  ('The Chooch', 16.00),
  ('The CLEMENZA', 16.00),
  ('The Made Man', 18.00),
  ('The Napolean', 16.00),
  ('The Paisano', 18.00),
  ('The Rothstein', 18.00),
  ('VIRGIN MARY', 14.00)
) AS p(name, price)
WHERE NOT mi.is_catering AND mi.name = p.name;

-- Drinks: $2.00, as in the store. Combos: as on the printed menu.
UPDATE public.menu_items AS mi SET base_price = p.price
FROM (VALUES
  ('Brio', 2.00), ('Coke', 2.00), ('Coke Zero', 2.00), ('Diet Coke', 2.00), ('Diet Pepsi', 2.00),
  ('Dr Pepper', 2.00), ('Gingerale', 2.00), ('Iced Tea', 2.00), ('Pepsi', 2.00), ('Root Beer', 2.00),
  ('Sprite', 2.00), ('Water', 2.00),
  ('Fries & Pop', 5.00), ('Special Fries & Pop', 8.00)
) AS p(name, price)
WHERE NOT mi.is_catering AND mi.name = p.name;

-- Options with a price on the printed menu.
-- Sub halal beef bacon $2, sub provolone $2 (on every item that has them).
UPDATE public.modifier_options o SET price_adjustment = 2.00
FROM public.modifier_groups g, public.menu_items mi
WHERE o.group_id = g.id AND g.menu_item_id = mi.id AND NOT mi.is_catering
  AND o.name IN ('Substitute For Halal Beef Bacon', 'Sub For Halal Beef Bacon', 'Sub For Provolone Cheese', 'Sub For Provolone');

-- Caesar salad: add grilled chicken or chicken cutlet $5.
UPDATE public.modifier_options o SET price_adjustment = 5.00
FROM public.modifier_groups g, public.menu_items mi
WHERE o.group_id = g.id AND g.menu_item_id = mi.id AND NOT mi.is_catering
  AND mi.name = 'Caesar Salad' AND o.name IN ('Add Grilled Chicken', 'Add Crispy Chicken');
