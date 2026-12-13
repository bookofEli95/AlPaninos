import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { View, Text, TextInput, TouchableOpacity, ScrollView, Keyboard, Dimensions } from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../../lib/supabase';
import { useDealBuilderStore } from '../../../store/dealBuilderStore';
import { useCartStore } from '../../../store/cartStore';
import { useBackHandler } from '../../../hooks/useBackHandler';
import SkeletonBox from '../../../components/Skeleton';
import ItemAddOns from '../../../components/ItemAddOns';
import DietaryTags from '../../../components/DietaryTags';
import { CATERING_RULES_SUMMARY, servesLabel } from '../../../lib/catering';
import { optionsConflict } from '../../../lib/modifierConflicts';
import { useFavourites } from '../../../hooks/useFavourites';
import { DIETARY_DISCLAIMER } from '../../../lib/dietary';
import { kitchenNoteSuggestions, takesKitchenNotes } from '../../../lib/kitchenNotes';
import { dropLabel, dropState } from '../../../lib/drops';
import { shadowSm } from '../../../lib/shadows';
import { tabularNums } from '../../../lib/typography';
import { isSoldOut } from '../../../lib/soldOut';

import Photo from '../../../components/Photo';
import { itemPhoto } from '../../../lib/images';

export default function ItemDetailScreen() {
  const {
    id: itemId,
    promoCode,
    promoTitle,
    returnTo,
    qty,
    dealSlot,
  } = useLocalSearchParams<{
    id: string;
    promoCode?: string;
    promoTitle?: string;
    returnTo?: string;
    qty?: string;
    dealSlot?: string;
  }>();
  // Picking a meal for a Mix & Match deal (app/(main)/deal-pick.tsx): the
  // button confirms it into the deal instead of adding it to the cart.
  const dealPromo = useDealBuilderStore((state) => state.promo);
  const setDealMeal = useDealBuilderStore((state) => state.setMeal);
  const dealMealIndex = dealSlot != null && dealSlot !== '' ? Number(dealSlot) : null;
  const dealMode = dealMealIndex != null && !Number.isNaN(dealMealIndex) && !!dealPromo;
  // Starting quantity -- the catering planner opens a package with the
  // number it suggested (e.g. 2 Drinks Packs).
  const initialQuantity = Math.max(1, Number(qty) || 1);
  const router = useRouter();
  const addItem = useCartStore((state) => state.addItem);
  const { isFavourite, toggleFavourite } = useFavourites();

  const [selections, setSelections] = useState<Record<string, string[]>>({});
  const [quantity, setQuantity] = useState(1);
  const [specialInstructions, setSpecialInstructions] = useState('');
  const [justAdded, setJustAdded] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const scrollViewRef = useRef<ScrollView>(null);

  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', (e) => setKeyboardHeight(e.endCoordinates.height));
    const hideSub = Keyboard.addListener('keyboardDidHide', () => setKeyboardHeight(0));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const { data, isLoading, error } = useQuery({
    queryKey: ['item', itemId],
    queryFn: async () => {
      const { data: itemData, error: itemError } = await supabase
        .from('menu_items')
        .select('*, menu_categories(name)')
        .eq('id', itemId)
        .single();
      if (itemError) throw itemError;

      const { data: groups, error: groupsError } = await supabase
        .from('modifier_groups')
        .select('*')
        .eq('menu_item_id', itemId)
        .order('sort_order');
      if (groupsError) throw groupsError;

      let options: any[] = [];
      if (groups && groups.length > 0) {
        const groupIds = groups.map((g) => g.id);
        const { data: opts, error: optsError } = await supabase
          .from('modifier_options')
          .select('*')
          .in('group_id', groupIds)
          .order('sort_order');
        if (optsError) throw optsError;
        options = opts || [];
      }

      // A catering option that is itself a menu item (a sandwich on a
      // board, a drink) shows that item's description and dietary tags --
      // found by its link (menu_item_id) or else by name at this store.
      // Extra, so a failure here never stops the package from loading.
      if ((itemData as any).is_catering && options.length > 0) {
        const linkedIds = Array.from(new Set(options.map((o: any) => o.menu_item_id).filter(Boolean)));
        const unlinkedNames = Array.from(new Set(options.filter((o: any) => !o.menu_item_id).map((o: any) => o.name)));
        const [byId, byName] = await Promise.all([
          linkedIds.length
            ? (supabase as any).from('menu_items').select('id, name, description, dietary_tags').in('id', linkedIds)
            : Promise.resolve({ data: [], error: null }),
          unlinkedNames.length
            ? (supabase as any)
                .from('menu_items')
                .select('id, name, description, dietary_tags')
                .eq('location_id', itemData.location_id)
                .eq('is_catering', false)
                .in('name', unlinkedNames)
            : Promise.resolve({ data: [], error: null }),
        ]);
        if (byId.error || byName.error) {
          console.warn('Failed to load option details:', (byId.error || byName.error).message);
        } else {
          const sourceById = new Map((byId.data || []).map((m: any) => [m.id, m]));
          const sourceByName = new Map((byName.data || []).map((m: any) => [String(m.name).toLowerCase(), m]));
          options = options.map((o: any) => {
            const source: any = o.menu_item_id ? sourceById.get(o.menu_item_id) : sourceByName.get(String(o.name).toLowerCase());
            return source
              ? { ...o, description: source.description || null, dietary_tags: source.dietary_tags ?? [] }
              : o;
          });
        }
      }

      // A board's or pack's choices where more than one can be picked get
      // -/+ steppers (4 of the same drink, 3 of one panino...), not just the
      // groups flagged allow_quantity in the database. A per-person
      // package's are plain picks (favourites, add-ons).
      const assembledGroups =
        groups?.map((group: any) => ({
          ...group,
          allow_quantity:
            !!group.allow_quantity ||
            (!!(itemData as any).is_catering && !(itemData as any).per_person && (group.max_selections ?? 0) > 1),
          modifier_options: options.filter((opt) => opt.group_id === group.id),
        })) || [];

      return { ...itemData, modifier_groups: assembledGroups };
    },
  });

  // This screen stays mounted between visits, so it would reopen scrolled
  // wherever it was left (e.g. back to a reward's list, then the same
  // sandwich again). Every visit starts at the top.
  useFocusEffect(
    useCallback(() => {
      scrollViewRef.current?.scrollTo({ y: 0, animated: false });
    }, [])
  );

  // A per-person catering package: the quantity is the headcount, from 10.
  const perPerson = !!(data as any)?.per_person;
  const maxQuantity = perPerson ? 1000 : 99;
  const perPersonRef = useRef(perPerson);
  perPersonRef.current = perPerson;
  useEffect(() => {
    if (perPerson && !qty) setQuantity(10);
  }, [perPerson, qty, data?.id]);

  useFocusEffect(
    useCallback(() => {
      setQuantity(qty ? initialQuantity : perPersonRef.current ? 10 : 1);
      setSpecialInstructions('');
      setJustAdded(false);

      const allGroups = data?.modifier_groups;
      if (!allGroups) {
        setSelections({});
        return;
      }

      const defaults: Record<string, string[]> = {};
      const applyDefaults = (group: any) => {
        // Never a choice that's sold out today.
        const options = (group.modifier_options || []).filter((opt: any) => !isSoldOut(opt));
        let chosenIds: string[] = options.filter((opt: any) => opt.is_default).map((opt: any) => opt.id);
        if (chosenIds.length === 0 && group.is_required && group.max_selections === 1 && options.length > 0) {
          chosenIds = [options[0].id];
        }
        if (chosenIds.length > 0) defaults[group.id] = chosenIds;

        chosenIds.forEach((optId: string) => {
          allGroups
            .filter((g: any) => g.parent_option_id === optId)
            .forEach(applyDefaults);
        });
      };

      allGroups.filter((g: any) => !g.parent_option_id).forEach(applyDefaults);
      setSelections(defaults);
    }, [data, initialQuantity])
  );

  const selectedOptionIds = useMemo(() => new Set(Object.values(selections).flat()), [selections]);
  const visibleGroups = useMemo(() => {
    const allGroups = data?.modifier_groups || [];
    const result: any[] = [];
    const addWithChildren = (group: any) => {
      result.push(group);
      (group.modifier_options || []).forEach((opt: any) => {
        if (!selectedOptionIds.has(opt.id)) return;
        allGroups
          .filter((g: any) => g.parent_option_id === opt.id)
          .forEach(addWithChildren);
      });
    };
    allGroups.filter((g: any) => !g.parent_option_id).forEach(addWithChildren);
    return result;
  }, [data, selectedOptionIds]);

  const clearDescendantSelections = (
    removedOptionIds: string[],
    selections: Record<string, string[]>
  ) => {
    const allGroups = data?.modifier_groups || [];
    const next = { ...selections };
    const queue = [...removedOptionIds];
    while (queue.length > 0) {
      const optionId = queue.shift()!;
      allGroups
        .filter((g: any) => g.parent_option_id === optionId)
        .forEach((g: any) => {
          queue.push(...(next[g.id] || []));
          delete next[g.id];
        });
    }
    return next;
  };

  const optionNameById = useMemo(() => {
    const map: Record<string, string> = {};
    (data?.modifier_groups || []).forEach((g: any) => {
      (g.modifier_options || []).forEach((o: any) => {
        map[o.id] = o.name;
      });
    });
    return map;
  }, [data]);

  // Quantity groups (modifier_groups.allow_quantity -- the catering boards'
  // paninos, the Drinks Pack's cans): the same option can be picked several
  // times, stored as that many repeats of its id, and max_selections caps
  // the total rather than the number of distinct options.
  // A choice that's sold out today can be taken off, not put on.
  const optionSoldOut = (optionId: string) =>
    isSoldOut((data?.modifier_groups || []).flatMap((g: any) => g.modifier_options || []).find((o: any) => o.id === optionId));

  const handleChangeOptionCount = (groupId: string, optionId: string, delta: 1 | -1, maxSelections: number) => {
    if (delta > 0 && optionSoldOut(optionId)) return;
    setSelections((prev) => {
      const current = prev[groupId] || [];
      if (delta > 0) {
        if (maxSelections && current.length >= maxSelections) return prev;
        return { ...prev, [groupId]: [...current, optionId] };
      }
      const index = current.lastIndexOf(optionId);
      if (index < 0) return prev;
      const next = [...current];
      next.splice(index, 1);
      return { ...prev, [groupId]: next };
    });
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  const handleToggleOption = (groupId: string, optionId: string, maxSelections: number) => {
    if (!(selections[groupId] || []).includes(optionId) && optionSoldOut(optionId)) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelections((prev) => {
      const groupSelections = prev[groupId] || [];
      const isSelected = groupSelections.includes(optionId);

      if (isSelected) {
        const next = { ...prev, [groupId]: groupSelections.filter((id) => id !== optionId) };
        return clearDescendantSelections([optionId], next);
      }

      const newOptionName = optionNameById[optionId];
      const conflictingIds = Object.values(prev)
        .flat()
        .filter((id) => {
          const existingName = optionNameById[id];
          return !!existingName && !!newOptionName && optionsConflict(existingName, newOptionName);
        });

      let next = prev;
      if (conflictingIds.length > 0) {
        const stripped: Record<string, string[]> = {};
        Object.entries(prev).forEach(([gId, ids]) => {
          stripped[gId] = ids.filter((id) => !conflictingIds.includes(id));
        });
        next = clearDescendantSelections(conflictingIds, stripped);
      }

      const currentGroupSelections = next[groupId] || [];

      if (maxSelections === 1) {
        return clearDescendantSelections(groupSelections, { ...next, [groupId]: [optionId] });
      }

      if (currentGroupSelections.length >= maxSelections) {
        return next;
      }

      return { ...next, [groupId]: [...currentGroupSelections, optionId] };
    });
  };

  const missingRequiredGroup = useMemo(() => {
    return visibleGroups.find((group: any) => {
      const count = (selections[group.id] || []).length;
      return count < (group.min_selections || (group.is_required ? 1 : 0));
    });
  }, [visibleGroups, selections]);

  // A drop can only be added while it's live (the database checks again
  // when the order is placed).
  const drop = data ? dropState(data as any) : 'none';
  const dropBlocked = drop === 'upcoming' || drop === 'ended';
  // Sold out today (the website's store screen): back tomorrow.
  const itemSoldOut = isSoldOut(data as any);
  const isValid = !missingRequiredGroup && !dropBlocked && !itemSoldOut;

  const calculatedPrice = useMemo(() => {
    if (!data) return 0;
    let total = data.base_price;
    visibleGroups.forEach((group: any) => {
      const groupSelectedIds = selections[group.id] || [];
      group.modifier_options?.forEach((opt: any) => {
        // Counted, not just checked -- a quantity group can hold repeats.
        const count = groupSelectedIds.filter((id) => id === opt.id).length;
        total += opt.price_adjustment * count;
      });
    });
    return total * quantity;
  }, [data, visibleGroups, selections, quantity]);

  const finalPrice = promoCode ? 0 : calculatedPrice;

  const goBackToCategory = useCallback(() => {
    if (dealMode) {
      router.replace({ pathname: '/(main)/deal-pick', params: { slot: String(dealMealIndex) } });
      return;
    }
    if (returnTo === 'cart') {
      router.replace('/(main)/cart');
      return;
    }
    // Opened from a reward's pick list on Deals or Profile: back there, where
    // the list is still open.
    if (returnTo === 'deals' || returnTo === 'profile') {
      router.replace(`/(main)/${returnTo}`);
      return;
    }
    // Opened from Home (Lunch Rush / Tonight picks, a drop): back to the
    // store's main menu rather than the category the item happens to be in.
    if (returnTo === 'menu' && data?.location_id) {
      router.replace(`/(main)/menu/${data.location_id}`);
      return;
    }
    if (!data) return;
    if (data.category_id) {
      router.replace({
        pathname: '/(main)/menu-category',
        params: {
          categoryId: data.category_id,
          categoryName: data.menu_categories?.name ?? '',
          locationId: data.location_id,
        },
      });
    } else {
      router.replace(`/(main)/menu/${data.location_id}`);
    }
  }, [data, returnTo, router, dealMode, dealMealIndex]);
  useBackHandler(goBackToCategory);

  const handleAddToCart = () => {
    if (!data || justAdded) return;

    const modifiers = visibleGroups.flatMap((group: any) => {
      const groupSelectedIds = selections[group.id] || [];
      // One entry per unit, so "2x Fat Tony" is two Fat Tony modifiers --
      // saved as two order_item_modifiers rows, and priced and reordered
      // with no special handling.
      return group.modifier_options.flatMap((opt: any) => {
        const count = groupSelectedIds.filter((id) => id === opt.id).length;
        return Array.from({ length: count }, () => ({
          optionId: opt.id,
          name: opt.name,
          price: opt.price_adjustment,
        }));
      });
    });

    const line = {
      cartItemId: Math.random().toString(36).substring(2, 9),
      menuItemId: data.id,
      name: data.name,
      basePrice: data.base_price,
      quantity: promoCode || dealMode ? 1 : quantity,
      modifiers,
      totalPrice: dealMode ? calculatedPrice / Math.max(quantity, 1) : finalPrice,
      specialInstructions: specialInstructions.trim() || undefined,
      promoCode: promoCode || undefined,
      imageUrl: data.image_url,
      perPerson: perPerson || undefined,
      isCatering: data.is_catering || undefined,
    };

    // A deal meal waits in the deal until the whole deal is confirmed.
    if (dealMode) {
      setDealMeal(dealMealIndex!, { item: line, locationId: data.location_id! });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setJustAdded(true);
      setTimeout(() => router.replace('/(main)/deals'), 500);
      return;
    }

    addItem(line, data.location_id!);

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setJustAdded(true);
    setTimeout(() => {
      goBackToCategory();
    }, 600);
  };

  const handleToggleQuickInstruction = (text: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSpecialInstructions((prev) => {
      const segments = prev
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const next = segments.includes(text)
        ? segments.filter((s) => s !== text)
        : [...segments, text];
      return next.join(', ');
    });
  };

  if (isLoading) {
    return (
      <View className="flex-1 bg-[#FAF6F0] pt-14 px-4">
        <SkeletonBox width={70} height={24} style={{ marginBottom: 16 }} />
        <SkeletonBox height={240} borderRadius={24} style={{ marginBottom: 20 }} />
        <SkeletonBox width="70%" height={32} style={{ marginBottom: 10 }} />
        <SkeletonBox width="90%" height={16} style={{ marginBottom: 8 }} />
        <SkeletonBox width={90} height={26} style={{ marginBottom: 24 }} />
        {[1, 2, 3].map((i) => (
          <SkeletonBox key={i} height={60} borderRadius={16} style={{ marginBottom: 12 }} />
        ))}
      </View>
    );
  }

  if (error || !data) {
    return (
      <View className="flex-1 bg-[#FAF6F0] pt-20 px-6 items-center justify-center">
        <Ionicons name="alert-circle-outline" size={40} color="#A61C14" />
        <Text className="text-[#A61C14] font-inter-bold text-lg mt-3 mb-1">
          {error ? 'Unable to load item' : 'Item not found'}
        </Text>
        <Text className="text-stone-500 text-center text-[13px] mb-6">
          {error ? error.message : 'This menu item is currently unavailable.'}
        </Text>
        <TouchableOpacity
          onPress={() => router.replace('/(main)')}
          className="bg-[#A61C14] px-6 py-3 rounded-xl active:bg-[#85140E]"
        >
          <Text className="text-[#F4ECE1] font-inter-bold text-sm">Return to Menu</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const hearted = isFavourite(data);

  return (
    <View className="flex-1 bg-[#FAF6F0] pt-12">
      <ScrollView
        ref={scrollViewRef}
        className="flex-1 px-4"
        contentContainerStyle={{ paddingBottom: keyboardHeight + 30 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      >
        <View className="flex-row items-center justify-between py-2 mb-2">
          <TouchableOpacity
            onPress={goBackToCategory}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            className="flex-row items-center py-2 pr-4 -ml-2"
          >
            <Ionicons name="chevron-back" size={26} color="#A61C14" />
            <Text className="text-[#A61C14] font-inter-bold text-base">Back</Text>
          </TouchableOpacity>

          {data.menu_categories?.name && (
            <View className="bg-white border border-stone-200 px-3 py-1 rounded-full">
              <Text className="text-stone-600 font-inter-semibold text-[13px] uppercase tracking-wider">
                {data.menu_categories.name}
              </Text>
            </View>
          )}
        </View>

        {itemPhoto(data) ? (
          <Photo
            uri={itemPhoto(data)}
            width={Dimensions.get('window').width}
            className="w-full rounded-3xl bg-stone-200 mb-4 shadow-sm"
            style={{ height: 300 }}
          />
        ) : (
          <View className="w-full h-40 rounded-3xl bg-stone-200/60 items-center justify-center mb-4">
            <Ionicons name="restaurant-outline" size={40} color="#78716C" />
          </View>
        )}

        <View className="mb-2">
          <View className="flex-row items-start">
            <Text className="flex-1 text-2xl font-display-bold text-[#1C1917] tracking-tight mr-3">{data.name}</Text>
            {/* Heart it: it joins "Your Favourites" at the top of the menu. */}
            <TouchableOpacity
              onPress={() => toggleFavourite(data)}
              activeOpacity={0.8}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityLabel={hearted ? 'Remove from favourites' : 'Add to favourites'}
              accessibilityState={{ selected: hearted }}
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                backgroundColor: '#FFFFFF',
                borderWidth: 1,
                borderColor: hearted ? '#F0B4AC' : '#E7E5E4',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name={hearted ? 'heart' : 'heart-outline'} size={21} color={hearted ? '#A61C14' : '#57534E'} />
            </TouchableOpacity>
          </View>
          {data.description && (
            <Text className="text-stone-600 mt-2 text-sm leading-5">{data.description}</Text>
          )}
          {/* Vegetarian / Gluten-free / Spicy / Contains Nuts, and the
              allergy note */}
          {(data.dietary_tags?.length ?? 0) > 0 && (
            <View className="mt-2">
              <DietaryTags tags={data.dietary_tags} />
              <Text className="text-xs text-[#78716C] leading-4 mt-1">{DIETARY_DISCLAIMER}</Text>
            </View>
          )}
          <Text className="text-2xl font-inter-bold mt-2.5 text-[#A61C14]">
            ${data.base_price.toFixed(2)}
            {perPerson && <Text className="text-base text-[#78716C]"> / person</Text>}
          </Text>
          {!!data.serves_min && (
            <View className="flex-row items-center mt-1">
              <Ionicons name="people-outline" size={14} color="#78716C" />
              <Text className="text-[#78716C] text-sm font-inter-medium ml-1">{servesLabel(data.serves_min, data.serves_max)}</Text>
            </View>
          )}
        </View>

        {data.is_catering && (
          <View className="flex-row items-center bg-white border border-stone-200 rounded-2xl p-3 mt-3">
            <Ionicons name="calendar-outline" size={18} color="#A61C14" />
            <Text className="text-[#1C1917] text-[13px] font-inter-medium ml-2.5 flex-1">{CATERING_RULES_SUMMARY}</Text>
          </View>
        )}

        {drop !== 'none' && (
          <View className="flex-row items-center bg-[#1C1917] rounded-2xl p-3 mt-3">
            <Ionicons name="flame" size={18} color="#F0B4AC" />
            <View className="ml-2.5 flex-1">
              <Text className="text-[#F0B4AC] font-inter-bold text-[11px] uppercase tracking-wider">
                App-Only Drop
              </Text>
              <Text className="text-[#F4ECE1] font-inter-semibold text-[13px]">{dropLabel(data as any)}</Text>
            </View>
          </View>
        )}

        {promoCode && (
          <View className="flex-row items-center bg-[#FAF6F0] border border-[#A61C14] rounded-2xl p-3 mt-3">
            <Ionicons name="gift" size={18} color="#A61C14" />
            <View className="ml-2.5 flex-1">
              <Text className="text-[#A61C14] font-inter-bold text-[13px] uppercase tracking-wider">
                Reward Unlocked
              </Text>
              <Text className="text-[#1C1917] font-inter-semibold text-[13px]">
                {promoTitle || 'Free Reward Item'} • Modifiers Included
              </Text>
            </View>
          </View>
        )}

        {visibleGroups.map((group: any) => {
          const selectedInGroup = selections[group.id] || [];
          const minRequired = group.min_selections || (group.is_required ? 1 : 0);
          const isGroupSatisfied = selectedInGroup.length >= minRequired;
          const isSingleChoice = group.max_selections === 1;

          return (
            <View key={group.id} className="mt-6 border-t border-stone-200/80 pt-4">
              <View className="flex-row justify-between items-center mb-3">
                <View className="flex-row items-center flex-1 mr-2">
                  <Text className="text-lg font-inter-bold text-[#1C1917] mr-2">{group.name}</Text>
                  {minRequired > 0 && !isGroupSatisfied && (
                    <View className="bg-amber-100 border border-amber-200 px-2 py-0.5 rounded-md">
                      <Text className="text-amber-800 text-xs font-inter-bold uppercase">Required</Text>
                    </View>
                  )}
                </View>

                <Text className="text-stone-500 text-[13px] font-inter-medium">
                  {(() => {
                    // A limit of tick boxes can't be more than there are: "Up
                    // to 12" over 3 add-ons is really "any of them". (Groups
                    // with - n + can.)
                    const optionCount = group.modifier_options?.length ?? 0;
                    const limit = group.allow_quantity
                      ? group.max_selections ?? 0
                      : Math.min(group.max_selections ?? 0, optionCount);
                    return isSingleChoice
                      ? 'Select 1'
                      : limit && minRequired === limit
                      ? `${selectedInGroup.length} of ${limit} chosen`
                      : group.allow_quantity && limit
                      ? `${selectedInGroup.length} chosen • up to ${limit}`
                      : limit && limit < optionCount
                      ? `Up to ${limit}`
                      : minRequired > 0
                      ? `At least ${minRequired}`
                      : 'Optional';
                  })()}
                </Text>
              </View>

              {group.allow_quantity && group.modifier_options?.some((o: any) => o.dietary_tags?.length > 0) && (
                <Text className="text-xs text-[#78716C] mb-2.5">{DIETARY_DISCLAIMER}</Text>
              )}

              {/* One full-width row per choice: a box (pick several) or
                  circle (pick one) on the left, the name, and its price on
                  the right. Picking one only changes its colours -- nothing
                  resizes or moves. Count-able ones (catering) have - / +. */}
              <View style={{ gap: 8 }}>
                {group.modifier_options?.map((option: any) => {
                  const isSelected = selectedInGroup.includes(option.id);
                  // Sold out today: shown, but can't be picked.
                  const optionSoldOutNow = isSoldOut(option);

                  if (group.allow_quantity) {
                    const count = selectedInGroup.filter((id: string) => id === option.id).length;
                    const groupFull = optionSoldOutNow || (!!group.max_selections && selectedInGroup.length >= group.max_selections);
                    return (
                      <View
                        key={option.id}
                        className={`flex-row justify-between items-center pl-3.5 pr-2 py-2 rounded-2xl border ${
                          count > 0 ? 'bg-white border-[#A61C14]' : 'bg-white/70 border-stone-200'
                        }`}
                        style={count > 0 ? shadowSm : undefined}
                      >
                        <View className="flex-1 mr-2">
                          <Text
                            className={`text-sm ${count > 0 ? 'font-inter-bold text-[#1C1917]' : 'font-inter-medium text-stone-800'}`}
                          >
                            {option.name}
                          </Text>
                          {optionSoldOutNow ? (
                            <Text className="text-xs font-inter-bold text-stone-500">SOLD OUT TODAY</Text>
                          ) : (
                            !promoCode &&
                            option.price_adjustment > 0 && (
                              <Text className="text-[13px] font-inter-bold text-[#A61C14]">
                                +${option.price_adjustment.toFixed(2)} each
                              </Text>
                            )
                          )}
                          {!!option.description && (
                            <Text className="text-[13px] text-stone-500 leading-4 mt-0.5" numberOfLines={3}>
                              {option.description}
                            </Text>
                          )}
                          <DietaryTags tags={option.dietary_tags} />
                        </View>
                        <View className="flex-row items-center bg-[#FAF6F0] rounded-xl p-1 border border-stone-200">
                          <TouchableOpacity
                            onPress={() => handleChangeOptionCount(group.id, option.id, -1, group.max_selections)}
                            disabled={count === 0}
                            className={`w-8 h-8 rounded-lg items-center justify-center ${count === 0 ? 'opacity-40' : 'bg-white'}`}
                            hitSlop={{ top: 6, bottom: 6, left: 6, right: 4 }}
                          >
                            <Ionicons name="remove" size={16} color="#1C1917" />
                          </TouchableOpacity>
                          <Text className="w-7 text-center text-sm font-inter-bold text-[#1C1917]">{count}</Text>
                          <TouchableOpacity
                            onPress={() => handleChangeOptionCount(group.id, option.id, 1, group.max_selections)}
                            disabled={groupFull}
                            className={`w-8 h-8 rounded-lg items-center justify-center ${groupFull ? 'opacity-40' : 'bg-white'}`}
                            hitSlop={{ top: 6, bottom: 6, left: 4, right: 6 }}
                          >
                            <Ionicons name="add" size={16} color="#1C1917" />
                          </TouchableOpacity>
                        </View>
                      </View>
                    );
                  }

                  return (
                    <TouchableOpacity
                      key={option.id}
                      onPress={() => handleToggleOption(group.id, option.id, group.max_selections)}
                      disabled={optionSoldOutNow && !isSelected}
                      activeOpacity={0.8}
                      accessibilityRole={isSingleChoice ? 'radio' : 'checkbox'}
                      accessibilityState={{ checked: isSelected, disabled: optionSoldOutNow && !isSelected }}
                      style={[
                        {
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: 14,
                          borderRadius: 16,
                          borderWidth: 1,
                          borderColor: isSelected ? '#A61C14' : '#E7E5E4',
                          backgroundColor: isSelected ? '#FFFFFF' : 'rgba(255,255,255,0.7)',
                        },
                        isSelected ? shadowSm : null,
                      ]}
                    >
                      <View className="flex-row items-center flex-1 mr-2">
                        <View
                          style={{
                            width: 20,
                            height: 20,
                            borderRadius: isSingleChoice ? 10 : 6,
                            borderWidth: 1,
                            borderColor: isSelected ? '#A61C14' : '#D6D3D1',
                            backgroundColor: isSelected ? '#A61C14' : '#FAFAF9',
                            alignItems: 'center',
                            justifyContent: 'center',
                            marginRight: 12,
                          }}
                        >
                          {isSelected &&
                            (isSingleChoice ? (
                              <View style={{ width: 7, height: 7, borderRadius: 3.5, backgroundColor: '#F4ECE1' }} />
                            ) : (
                              <Ionicons name="checkmark" size={13} color="#F4ECE1" />
                            ))}
                        </View>
                        <Text className={`flex-1 text-sm font-inter-medium ${optionSoldOutNow && !isSelected ? 'text-stone-400' : 'text-stone-800'}`}>
                          {option.name}
                        </Text>
                      </View>

                      {optionSoldOutNow ? (
                        <Text className="font-inter-bold text-xs text-stone-500">SOLD OUT</Text>
                      ) : !promoCode && option.price_adjustment > 0 && (
                        <Text
                          className="font-inter-bold text-xs"
                          style={{ color: isSelected ? '#A61C14' : '#78716C' }}
                        >
                          +${option.price_adjustment.toFixed(2)}
                        </Text>
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          );
        })}

        {takesKitchenNotes(data.menu_categories?.name) && (
          <View className="mt-6 border-t border-stone-200/80 pt-4">
            <Text className="text-base font-inter-bold text-[#1C1917] mb-1">Special Kitchen Notes</Text>
            <Text className="text-stone-500 text-[13px] mb-3">
              Tap a common instruction or enter custom preferences below.
            </Text>

            <View className="flex-row flex-wrap gap-1.5 mb-2.5">
              {kitchenNoteSuggestions(
                data,
                data.menu_categories?.name,
                (data.modifier_groups || []).flatMap((g: any) => (g.modifier_options || []).map((o: any) => o.name))
              ).map((preset) => {
                const isActive = specialInstructions.includes(preset);
                return (
                  <TouchableOpacity
                    key={preset}
                    onPress={() => handleToggleQuickInstruction(preset)}
                    className={`px-3 py-1.5 rounded-full border ${
                      isActive ? 'bg-[#A61C14] border-[#A61C14]' : 'bg-white border-stone-200'
                    }`}
                  >
                    <Text className={`text-[13px] font-inter-semibold ${isActive ? 'text-[#F4ECE1]' : 'text-stone-700'}`}>
                      {preset}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TextInput
              className="bg-white border border-stone-300 rounded-2xl p-3.5 text-sm text-[#1C1917] min-h-[80px]"
              placeholder="Allergies, packaging preferences, extra napkins..."
              placeholderTextColor="#A8A29E"
              value={specialInstructions}
              onChangeText={setSpecialInstructions}
              onFocus={() => setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 120)}
              multiline
              textAlignVertical="top"
            />
          </View>
        )}

        {/* Not while claiming a reward, building a deal or ordering catering. */}
        {!promoCode && !dealMode && !data.is_catering && (
          <View className="mt-2 mb-6">
            <ItemAddOns locationId={data.location_id!} excludeCategoryName={data.menu_categories?.name} />
          </View>
        )}
      </ScrollView>

      <View className="px-5 pt-3 pb-8 border-t border-stone-200 bg-white shadow-lg">
        {!promoCode && !dealMode && (
          <View className="flex-row items-center justify-between mb-3">
            <Text className="text-sm font-inter-bold text-[#1C1917]">{perPerson ? 'People' : 'Quantity'}</Text>
            <View className="flex-row items-center bg-[#FAF6F0] rounded-xl p-1 border border-stone-200">
              <TouchableOpacity
                className="bg-white w-8 h-8 rounded-lg items-center justify-center shadow-sm"
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setQuantity(Math.max(1, quantity - 1));
                }}
              >
                <Ionicons name="remove" size={16} color="#1C1917" />
              </TouchableOpacity>
              {perPerson ? (
                <TextInput
                  value={String(quantity)}
                  onChangeText={(text) => {
                    const n = Number(text.replace(/[^0-9]/g, '').slice(0, 4));
                    setQuantity(Math.min(maxQuantity, Math.max(1, n || 1)));
                  }}
                  keyboardType="number-pad"
                  accessibilityLabel="Number of people"
                  className="px-3 min-w-[56px] text-center text-sm font-inter-bold text-[#1C1917]"
                />
              ) : (
                <Text className="px-4 text-sm font-inter-bold text-[#1C1917]">{quantity}</Text>
              )}
              <TouchableOpacity
                className="bg-white w-8 h-8 rounded-lg items-center justify-center shadow-sm"
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setQuantity(Math.min(maxQuantity, quantity + 1));
                }}
              >
                <Ionicons name="add" size={16} color="#1C1917" />
              </TouchableOpacity>
            </View>
          </View>
        )}

        <TouchableOpacity
          onPress={handleAddToCart}
          disabled={!isValid || justAdded}
          activeOpacity={0.9}
          className={`py-4 px-5 rounded-2xl items-center flex-row justify-between shadow-sm ${
            justAdded ? 'bg-emerald-600' : isValid ? 'bg-[#A61C14] active:bg-[#85140E]' : 'bg-stone-300'
          }`}
        >
          {justAdded ? (
            <View className="flex-1 flex-row items-center justify-center">
              <Ionicons name="checkmark-circle" size={20} color="#F4ECE1" style={{ marginRight: 6 }} />
              <Text className="font-inter-bold text-base text-[#F4ECE1]">
                {dealMode ? `Meal ${dealMealIndex! + 1} Confirmed!` : 'Added to Cart!'}
              </Text>
            </View>
          ) : !isValid ? (
            <View className="flex-1 items-center justify-center">
              <Text className="font-inter-bold text-sm text-stone-500">
                {itemSoldOut
                  ? 'Sold out today'
                  : dropBlocked
                  ? dropLabel(data as any)
                  : `Select ${missingRequiredGroup?.name || 'Required Options'} to Continue`}
              </Text>
            </View>
          ) : (
            <>
              <Text className="font-inter-bold text-base text-[#F4ECE1]">
                {dealMode ? `Confirm Meal ${dealMealIndex! + 1}` : promoCode ? 'Claim Free Item' : 'Add to Cart'}
              </Text>
              <View className="flex-row items-center">
                <Text className="font-inter-bold text-base text-[#F4ECE1] mr-1.5" style={tabularNums}>
                  {promoCode ? 'FREE' : `$${(dealMode ? calculatedPrice / Math.max(quantity, 1) : finalPrice).toFixed(2)}`}
                </Text>
                <Ionicons name="arrow-forward" size={16} color="#F4ECE1" />
              </View>
            </>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}