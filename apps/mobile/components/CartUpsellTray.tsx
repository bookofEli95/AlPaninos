import { useMemo } from 'react';
import { View, Text, TouchableOpacity, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { supabase } from '../lib/supabase';
import { useCartStore, CartItem } from '../store/cartStore';
import { notSoldOutFilter } from '../lib/soldOut';

import Photo from './Photo';
type UpsellItem = { id: string; name: string; base_price: number; image_url: string | null; hasModifiers: boolean };

// Candidates come straight off each item's own upsell_group column (see the
// menu_item_upsell_group migration) rather than matching against a
// hardcoded name list -- a staffer renaming "Side Garlic Aioli" to "House
// Garlic Aioli" in Studio no longer silently drops it out of the tray with
// nothing to notice.
const SANDWICH_CATEGORY_NAMES = ['The Mob', "Al's Wraps"];

type Bucket = { key: string; title: string; items: UpsellItem[] };

export default function CartUpsellTray({
  items,
  locationId,
  cartTotal,
}: {
  items: CartItem[];
  locationId: string;
  cartTotal: number;
}) {
  const router = useRouter();
  const cartItems = useCartStore((state) => state.items);
  const incrementSimpleItemRaw = useCartStore((state) => state.incrementSimpleItem);
  const decrementSimpleItemRaw = useCartStore((state) => state.decrementSimpleItem);

  const incrementSimpleItem: typeof incrementSimpleItemRaw = (...args) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    incrementSimpleItemRaw(...args);
  };
  const decrementSimpleItem: typeof decrementSimpleItemRaw = (...args) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    decrementSimpleItemRaw(...args);
  };

  const { data: catalog } = useQuery({
    queryKey: ['upsellCatalog', locationId],
    queryFn: async () => {
      const { data: categories, error: catError } = await supabase
        .from('menu_categories')
        .select('id, name')
        .eq('location_id', locationId)
        .in('name', ['Sides', 'Desserts', 'Sauces', 'Extras', 'Drinks', ...SANDWICH_CATEGORY_NAMES]);
      if (catError) throw catError;

      const categoryNameById = Object.fromEntries((categories || []).map((c) => [c.id, c.name]));

      const { data: menuItems, error: itemsError } = await supabase
        .from('menu_items')
        .select('id, name, base_price, image_url, is_available, category_id, upsell_group')
        .eq('location_id', locationId)
        .eq('is_available', true)
        .or(notSoldOutFilter())
        .in('category_id', (categories || []).map((c) => c.id));
      if (itemsError) throw itemsError;

      // Greek Fries/Philly Fries/Pulled Pork Fries have real topping
      // modifier groups; a plain one-tap add would silently skip them
      // instead of letting the customer pick toppings. Flagging which
      // items actually have any group lets the render below send those to
      // the same item-detail customization screen every other modifier-
      // bearing item already uses, instead of building a second picker UI
      // just for this tray.
      const itemIds = (menuItems || []).map((m: any) => m.id);
      const { data: groupRows, error: groupsError } = await supabase
        .from('modifier_groups')
        .select('menu_item_id')
        .in('menu_item_id', itemIds);
      if (groupsError) throw groupsError;
      const itemIdsWithModifiers = new Set((groupRows || []).map((g: any) => g.menu_item_id));

      const upsellItems: (UpsellItem & { upsell_group: string | null })[] = (menuItems || []).map((m: any) => ({
        ...m,
        hasModifiers: itemIdsWithModifiers.has(m.id),
      }));

      return {
        categoryNameByItemId: Object.fromEntries(
          (menuItems || []).map((m: any) => [m.id, categoryNameById[m.category_id]])
        ) as Record<string, string>,
        upsellGroupByItemId: Object.fromEntries(
          (menuItems || []).map((m: any) => [m.id, m.upsell_group])
        ) as Record<string, string | null>,
        itemsByGroup: {
          sauce: upsellItems.filter((m) => m.upsell_group === 'sauce'),
          meal: upsellItems.filter((m) => m.upsell_group === 'meal'),
          dessert: upsellItems.filter((m) => m.upsell_group === 'dessert'),
        } as Record<'sauce' | 'meal' | 'dessert', UpsellItem[]>,
      };
    },
    enabled: !!locationId,
  });

  const buckets: Bucket[] = useMemo(() => {
    if (!catalog) return [];

    const hasByGroup = (group: string) =>
      items.some((i) => catalog.upsellGroupByItemId[i.menuItemId] === group);

    const hasSandwich = items.some((i) => SANDWICH_CATEGORY_NAMES.includes(catalog.categoryNameByItemId[i.menuItemId]));
    const hasDrink = items.some((i) => catalog.categoryNameByItemId[i.menuItemId] === 'Drinks');
    const hasMealSide = hasByGroup('meal');

    const result: Bucket[] = [];
    if (!hasMealSide && !hasDrink) {
      const meal = catalog.itemsByGroup.meal.slice(0, 3);
      if (meal.length > 0) result.push({ key: 'meal', title: 'Make It a Meal', items: meal });
    }
    // Dunk It and Sweet Finish stay put once triggered, rather than
    // vanishing the moment their item lands in the cart -- otherwise the
    // only way to adjust quantity or add a second flavor is to scroll up
    // and use the cart line's Remove link and start over. Make It a Meal
    // is left as before (hides once satisfied) since the user only asked
    // for the "stays visible" treatment on these two.
    if (hasSandwich) {
      const dips = catalog.itemsByGroup.sauce;
      if (dips.length > 0) result.push({ key: 'dunk', title: 'Dunk It', items: dips });
    }
    if (cartTotal > 20) {
      const sweets = catalog.itemsByGroup.dessert;
      if (sweets.length > 0) result.push({ key: 'sweet', title: 'Sweet Finish', items: sweets });
    }
    return result;
  }, [catalog, items, cartTotal]);

  if (buckets.length === 0) return null;

  // All the suggestions in one short row (not a block per kind), each card
  // saying what it's for -- "Make it a meal", "Dunk it", "Sweet finish".
  const cards = buckets.flatMap((bucket) => bucket.items.map((upsellItem) => ({ bucket, upsellItem })));
  if (cards.length === 0) return null;

  return (
    <View className="mt-4">
      <Text className="text-xs font-inter-bold uppercase tracking-wider text-stone-500 mb-2 px-1">Goes great with</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingRight: 8 }}
        style={{ marginHorizontal: -16 }}
      >
        <View style={{ width: 16 }} />
        {cards.map(({ bucket, upsellItem }) => {
          const qty = cartItems.find((i) => i.menuItemId === upsellItem.id && i.modifiers.length === 0)?.quantity || 0;
          const add = () =>
            incrementSimpleItem(
              {
                menuItemId: upsellItem.id,
                name: upsellItem.name,
                basePrice: upsellItem.base_price,
                imageUrl: upsellItem.image_url,
              },
              locationId
            );
          return (
            <View
              key={`${bucket.key}-${upsellItem.id}`}
              className="bg-white rounded-2xl border border-stone-200 flex-row items-center mr-2.5 p-2"
              style={{ width: 216 }}
            >
              {upsellItem.image_url ? (
                <Photo uri={upsellItem.image_url} width={48} className="w-12 h-12 rounded-xl bg-stone-200" />
              ) : (
                <View className="w-12 h-12 rounded-xl bg-[#FAF6F0]" />
              )}
              <View className="flex-1 ml-2.5 mr-1.5">
                <Text className="text-[10px] font-inter-bold uppercase tracking-wider text-[#A61C14]" numberOfLines={1}>
                  {bucket.title}
                </Text>
                <Text className="text-[13px] font-inter-semibold text-[#1C1917] leading-4" numberOfLines={2}>
                  {upsellItem.name}
                </Text>
                <Text className="text-xs font-inter-bold text-stone-500 mt-0.5">+${upsellItem.base_price.toFixed(2)}</Text>
              </View>
              {upsellItem.hasModifiers ? (
                <TouchableOpacity
                  onPress={() => router.push({ pathname: `/(main)/item/${upsellItem.id}`, params: { returnTo: 'cart' } })}
                  accessibilityLabel={`Choose options for ${upsellItem.name}`}
                  className="w-8 h-8 rounded-full bg-[#A61C14] items-center justify-center"
                >
                  <Ionicons name="chevron-forward" size={16} color="#F4ECE1" />
                </TouchableOpacity>
              ) : qty === 0 ? (
                <TouchableOpacity
                  onPress={add}
                  accessibilityLabel={`Add ${upsellItem.name}`}
                  className="w-8 h-8 rounded-full bg-[#A61C14] items-center justify-center"
                >
                  <Ionicons name="add" size={18} color="#F4ECE1" />
                </TouchableOpacity>
              ) : (
                <View className="items-center bg-stone-100 rounded-full" style={{ padding: 2 }}>
                  <TouchableOpacity
                    onPress={add}
                    accessibilityLabel={`One more ${upsellItem.name}`}
                    className="w-6 h-6 rounded-full bg-white items-center justify-center"
                  >
                    <Ionicons name="add" size={13} color="#1C1917" />
                  </TouchableOpacity>
                  <Text className="text-xs font-inter-bold text-[#1C1917]">{qty}</Text>
                  <TouchableOpacity
                    onPress={() => decrementSimpleItem(upsellItem.id)}
                    accessibilityLabel={`One less ${upsellItem.name}`}
                    className="w-6 h-6 rounded-full bg-white items-center justify-center"
                  >
                    <Ionicons name="remove" size={13} color="#1C1917" />
                  </TouchableOpacity>
                </View>
              )}
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}
