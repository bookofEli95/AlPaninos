import { Modal, View, Text, TouchableOpacity, ScrollView, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { WHEEL_RULES } from '../lib/wheelRules';

const RED = '#A61C14';

// The Welcome Wheel's official rules, over the wheel ("Official rules" at the
// bottom of the wheel screen). Closing it goes straight back to the wheel,
// spin and all.
export default function WheelRulesSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View
        className="flex-1 bg-[#FAF6F0]"
        style={{ paddingTop: Platform.OS === 'ios' ? 16 : insets.top + 12 }}
      >
        <View className="flex-row items-center justify-between px-4 mb-3">
          <Text className="flex-1 text-2xl font-display-bold text-[#1C1917] tracking-tight mr-3">
            Welcome Wheel Official Rules
          </Text>
          <TouchableOpacity
            onPress={onClose}
            accessibilityLabel="Close"
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            className="w-9 h-9 rounded-full bg-white border border-stone-200 items-center justify-center"
          >
            <Ionicons name="close" size={20} color={RED} />
          </TouchableOpacity>
        </View>

        <ScrollView
          className="flex-1 px-4"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
        >
          <View className="bg-white rounded-2xl border border-stone-200 shadow-sm px-4">
            {WHEEL_RULES.map((section, i) => (
              <View
                key={section.heading}
                className={`flex-row py-4 ${i < WHEEL_RULES.length - 1 ? 'border-b border-stone-100' : ''}`}
              >
                <View className="w-6 h-6 rounded-full bg-[#FAF6F0] border border-stone-200 items-center justify-center mr-3 mt-0.5">
                  <Text className="text-[11px] font-inter-extrabold text-[#A61C14]">{i + 1}</Text>
                </View>
                <View className="flex-1">
                  <Text className="text-[15px] font-inter-bold text-[#1C1917] mb-1">{section.heading}</Text>
                  <Text className="text-sm text-stone-600 leading-[22px]">{section.body}</Text>
                </View>
              </View>
            ))}
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}
