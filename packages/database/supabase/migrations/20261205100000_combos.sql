-- The two combos, as on the printed menu, at every store:
--   Al's Combo, $5: fries, Caesar salad or seasonal soup, and a pop
--     (was "Fries & Pop": no more Greek or Philly fries in it, and no
--     "Make It A Combo" choice inside a combo).
--   Mr. Panino Combo, $8: Al's hot potato salad, Greek fries or Philly
--     fries, and a pop (was "Special Fries & Pop").
-- In both, the side comes first and the drink second. Al's Combo starts on
-- fries; Mr. Panino Combo on Al's hot potato salad, listed first -- its
-- fries open more choices (toppings), so they're the ones to pick on
-- purpose. Anything else in Combo comes off the menu.
--
-- A choice that's going is deleted -- unless a past order has it, in which
-- case it's taken off the item and kept (in a group that belongs to no
-- item) so that order still shows what was in it. Safe to run again.

DO $$
DECLARE
  it RECORD;
  al BOOLEAN;
  side_id UUID;
  drink_id UUID;
  holder UUID;
  going UUID[];
  opt UUID;
  grp UUID;
BEGIN
  FOR it IN
    SELECT mi.id, mi.name
    FROM public.menu_items mi JOIN public.menu_categories c ON c.id = mi.category_id
    WHERE c.name = 'Combo' AND NOT mi.is_catering
      AND mi.name IN ('Fries & Pop', 'Special Fries & Pop', 'Al''s Combo', 'Mr. Panino Combo')
  LOOP
    al := it.name IN ('Fries & Pop', 'Al''s Combo');
    holder := NULL;

    -- Name, price and what's in it.
    UPDATE public.menu_items SET
      name = CASE WHEN al THEN 'Al''s Combo' ELSE 'Mr. Panino Combo' END,
      base_price = CASE WHEN al THEN 5.00 ELSE 8.00 END,
      description = CASE WHEN al
        THEN 'Fries, Caesar salad or seasonal soup, and a pop.'
        ELSE 'Al''s hot potato salad, Greek fries or Philly fries, and a pop.' END,
      is_available = true
    WHERE id = it.id;

    SELECT id INTO side_id FROM public.modifier_groups
    WHERE menu_item_id = it.id AND parent_option_id IS NULL AND name IN ('Choose Your Side', 'Choose Your Fries')
    ORDER BY sort_order LIMIT 1;
    SELECT id INTO drink_id FROM public.modifier_groups
    WHERE menu_item_id = it.id AND parent_option_id IS NULL AND name IN ('Drinks', 'Choose Your Drink')
    ORDER BY sort_order LIMIT 1;

    -- What's going: Al's Combo's Greek and Philly fries, and any "Make It
    -- A Combo" choices.
    going := ARRAY(
      SELECT o.id FROM public.modifier_options o
      WHERE (al AND o.group_id = side_id AND (o.name ILIKE '%greek fries%' OR o.name ILIKE '%philly fries%'))
         OR o.group_id IN (
           SELECT g.id FROM public.modifier_groups g
           WHERE g.menu_item_id = it.id AND g.parent_option_id IS NULL AND g.name ILIKE '%combo%'
         )
    );
    FOREACH opt IN ARRAY going LOOP
      BEGIN
        -- Its own choices (toppings) go with it.
        DELETE FROM public.modifier_options WHERE id = opt;
      EXCEPTION WHEN foreign_key_violation THEN
        -- On a past order: off the item, kept for that order.
        IF holder IS NULL THEN
          INSERT INTO public.modifier_groups (menu_item_id, parent_option_id, name, is_required, min_selections, max_selections, sort_order)
          VALUES (NULL, NULL, 'No longer offered: ' || CASE WHEN al THEN 'Al''s Combo' ELSE 'Mr. Panino Combo' END, false, 0, 0, 999)
          RETURNING id INTO holder;
        END IF;
        UPDATE public.modifier_options SET group_id = holder, is_default = false WHERE id = opt;
        -- And the groups under it, all the way down.
        WITH RECURSIVE under AS (
          SELECT g.id FROM public.modifier_groups g WHERE g.parent_option_id = opt
          UNION
          SELECT g.id FROM public.modifier_groups g
          JOIN public.modifier_options o ON o.id = g.parent_option_id
          JOIN under u ON u.id = o.group_id
        )
        UPDATE public.modifier_groups SET menu_item_id = NULL WHERE id IN (SELECT id FROM under);
      END;
    END LOOP;
    -- The "Make It A Combo" group itself, now empty.
    DELETE FROM public.modifier_groups g
    WHERE g.menu_item_id = it.id AND g.parent_option_id IS NULL AND g.name ILIKE '%combo%'
      AND NOT EXISTS (SELECT 1 FROM public.modifier_options o WHERE o.group_id = g.id);

    -- The side, first: Al's starting on fries, Mr. Panino's on the hot
    -- potato salad.
    IF side_id IS NOT NULL THEN
      UPDATE public.modifier_groups
      SET name = 'Choose Your Side', sort_order = 0, is_required = true, min_selections = 1, max_selections = 1
      WHERE id = side_id;
      UPDATE public.modifier_options SET name = 'Caesar Salad' WHERE group_id = side_id AND name = 'Side Caesar Salad';
      UPDATE public.modifier_options o SET
        is_default = CASE WHEN al THEN lower(o.name) = 'fries' ELSE o.name ILIKE '%potato salad%' END,
        sort_order = CASE
          WHEN al THEN CASE lower(o.name) WHEN 'fries' THEN 0 WHEN 'caesar salad' THEN 1 WHEN 'seasonal soup' THEN 2 ELSE 9 END
          ELSE CASE WHEN o.name ILIKE '%potato salad%' THEN 0 WHEN o.name ILIKE '%greek fries%' THEN 1 WHEN o.name ILIKE '%philly fries%' THEN 2 ELSE 9 END
        END
      WHERE o.group_id = side_id;
    END IF;

    -- Then the drink.
    IF drink_id IS NOT NULL THEN
      UPDATE public.modifier_groups SET name = 'Choose Your Drink', sort_order = 1 WHERE id = drink_id;
    END IF;
  END LOOP;
END $$;

-- These two are the only combos.
UPDATE public.menu_items mi
SET is_available = false
FROM public.menu_categories c
WHERE c.id = mi.category_id AND c.name = 'Combo' AND NOT mi.is_catering
  AND mi.name NOT IN ('Al''s Combo', 'Mr. Panino Combo');
