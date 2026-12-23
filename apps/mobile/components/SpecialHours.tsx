import { View, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { WeekHours, specialDays } from '../lib/hours';

// On a store's card: the coming days that are different ("Fri, Dec 25
// Closed · Christmas Day"), set on the store screen. Nothing when there are
// none.
export default function SpecialHours({ hours }: { hours: WeekHours | null | undefined }) {
  const days = specialDays(hours);
  if (!days.length) return null;
  return (
    <View className="mt-3 bg-[#FAF6F0] rounded-xl px-3 py-2.5">
      <View className="flex-row items-center mb-1">
        <Ionicons name="calendar-outline" size={13} color="#A61C14" />
        <Text className="text-[#A61C14] font-inter-bold text-[13px] ml-1.5">Special hours</Text>
      </View>
      {days.map((d) => (
        <View key={d.key} className="flex-row justify-between py-0.5">
          <Text className="text-[13px] text-[#1C1917] font-inter-semibold flex-1 mr-2">
            {d.day}
            {d.note ? <Text className="text-stone-500 font-inter-medium">{`  ${d.note}`}</Text> : null}
          </Text>
          <Text className="text-[13px] text-stone-600">{d.time}</Text>
        </View>
      ))}
    </View>
  );
}
