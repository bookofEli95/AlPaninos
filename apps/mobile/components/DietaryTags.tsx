import { View, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { DIETARY_LABELS, BADGE_STYLE, BadgeTag, badgeTags } from '../lib/dietary';

// "Vegetarian" / "Gluten-free" / "Spicy" / "Contains Nuts" chips, in the
// badges' colours. Renders nothing when untagged.
export default function DietaryTags({ tags }: { tags: string[] | null | undefined }) {
  const known = (tags || []).filter((t) => DIETARY_LABELS[t]);
  if (known.length === 0) return null;
  // The badge ones first (Vegetarian, Gluten-free, Spicy), then "Contains".
  const ordered = [...badgeTags(known), ...known.filter((t) => !(t in BADGE_STYLE))];
  return (
    <View className="flex-row flex-wrap mt-1">
      {ordered.map((tag) => {
        const badge = BADGE_STYLE[tag as BadgeTag];
        return (
          <View
            key={tag}
            className="flex-row items-center px-1.5 py-0.5 rounded-md mr-1 mb-0.5 border"
            style={
              badge
                ? { backgroundColor: `${badge.color}14`, borderColor: `${badge.color}55` }
                : { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }
            }
          >
            {tag === 'vegetarian' && <Ionicons name="leaf" size={11} color={badge.color} style={{ marginRight: 3 }} />}
            {tag === 'spicy' && <Ionicons name="flame" size={11} color={badge.color} style={{ marginRight: 3 }} />}
            <Text className="text-[11px] font-inter-bold" style={{ color: badge ? badge.color : '#92400E' }}>
              {DIETARY_LABELS[tag]}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

// The small round badges on a menu photo: a leaf (vegetarian), "GF"
// (gluten-free), a flame (spicy). Renders nothing when there are none.
export function DietaryBadges({ tags, size = 22 }: { tags: string[] | null | undefined; size?: number }) {
  const shown = badgeTags(tags);
  if (shown.length === 0) return null;
  return (
    <View
      style={{ flexDirection: 'row', gap: 4 }}
      accessible
      accessibilityLabel={shown.map((t) => DIETARY_LABELS[t]).join(', ')}
    >
      {shown.map((tag) => (
        <View
          key={tag}
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: BADGE_STYLE[tag].color,
            borderWidth: 1.5,
            borderColor: '#FFFFFF',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {tag === 'gluten_free' ? (
            <Text style={{ color: '#FFFFFF', fontSize: size * 0.38, fontFamily: 'Inter_800ExtraBold', letterSpacing: -0.3 }}>GF</Text>
          ) : (
            <Ionicons name={tag === 'vegetarian' ? 'leaf' : 'flame'} size={size * 0.55} color="#FFFFFF" />
          )}
        </View>
      ))}
    </View>
  );
}

// A menu filter button: Vegetarian, Gluten-free or Spicy, with how many
// items have it. Filled in the badge's colour while it's on.
export function DietaryFilterChip({
  tag,
  on,
  count,
  onPress,
}: {
  tag: BadgeTag;
  on: boolean;
  count: number;
  onPress: () => void;
}) {
  const color = BADGE_STYLE[tag].color;
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={`${DIETARY_LABELS[tag]}, ${count} items`}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        paddingLeft: 4,
        paddingRight: 11,
        paddingVertical: 4,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: on ? color : '#D6D3D1',
        backgroundColor: on ? color : '#FFFFFF',
      }}
    >
      <View
        style={{
          width: 22,
          height: 22,
          borderRadius: 11,
          backgroundColor: on ? 'rgba(255,255,255,0.22)' : color,
          alignItems: 'center',
          justifyContent: 'center',
          marginRight: 6,
        }}
      >
        {tag === 'gluten_free' ? (
          <Text style={{ color: '#FFFFFF', fontSize: 9, fontFamily: 'Inter_800ExtraBold' }}>GF</Text>
        ) : (
          <Ionicons name={tag === 'vegetarian' ? 'leaf' : 'flame'} size={12} color="#FFFFFF" />
        )}
      </View>
      <Text style={{ fontSize: 13, fontFamily: 'Inter_700Bold', color: on ? '#FFFFFF' : '#44403C' }}>{DIETARY_LABELS[tag]}</Text>
      <Text style={{ fontSize: 12, fontFamily: 'Inter_600SemiBold', color: on ? 'rgba(255,255,255,0.8)' : '#A8A29E', marginLeft: 5 }}>
        {count}
      </Text>
    </TouchableOpacity>
  );
}
