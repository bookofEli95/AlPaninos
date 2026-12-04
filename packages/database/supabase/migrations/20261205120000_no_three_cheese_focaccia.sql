-- Three cheese focaccia is off the menu for good, at every store: it was a
-- +$1 "Upgrade Your Focaccia" choice on the focaccia sandwiches. Jalapeño
-- cheddar focaccia stays. My Cousin Vinny (already on jalapeño cheddar)
-- had nothing else to upgrade to, so its "Upgrade Your Focaccia" goes.
--
-- The choice is deleted -- unless a past order has it, in which case it's
-- taken off the sandwich and kept (in a group that belongs to no item) so
-- that order still shows what was in it. Safe to run again.

DO $$
DECLARE
  opt RECORD;
  holder UUID;
BEGIN
  FOR opt IN
    SELECT o.id
    FROM public.modifier_options o JOIN public.modifier_groups g ON g.id = o.group_id
    WHERE g.menu_item_id IS NOT NULL AND o.name ILIKE '%three cheese focaccia%'
  LOOP
    BEGIN
      DELETE FROM public.modifier_options WHERE id = opt.id;
    EXCEPTION WHEN foreign_key_violation THEN
      IF holder IS NULL THEN
        SELECT id INTO holder FROM public.modifier_groups
        WHERE menu_item_id IS NULL AND parent_option_id IS NULL AND name = 'No longer offered: Three Cheese Focaccia'
        LIMIT 1;
        IF holder IS NULL THEN
          INSERT INTO public.modifier_groups (menu_item_id, parent_option_id, name, is_required, min_selections, max_selections, sort_order)
          VALUES (NULL, NULL, 'No longer offered: Three Cheese Focaccia', false, 0, 0, 999)
          RETURNING id INTO holder;
        END IF;
      END IF;
      UPDATE public.modifier_options SET group_id = holder, is_default = false WHERE id = opt.id;
    END;
  END LOOP;
END $$;

-- An "Upgrade Your Focaccia" left with nothing in it (My Cousin Vinny).
DELETE FROM public.modifier_groups g
WHERE g.name = 'Upgrade Your Focaccia' AND g.menu_item_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.modifier_options o WHERE o.group_id = g.id);
