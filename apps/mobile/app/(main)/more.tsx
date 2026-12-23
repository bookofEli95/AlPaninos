import { useCallback, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, Linking } from 'react-native';
import { Alert } from '../../lib/alert';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '../../store/authStore';
import { useCartStore } from '../../store/cartStore';
import { useLocations } from '../../hooks/useLocations';
import { storeStatus } from '../../lib/hours';
import SpecialHours from '../../components/SpecialHours';
import { canChangeStore, isComingSoon } from '../../lib/launch';
import AccountSetupSheet from '../../components/AccountSetupSheet';
import GuestJoinCard from '../../components/GuestJoinCard';
import { confirmSwitchToExistingAccount, signOutToLogin as signOutToLoginScreen, welcomeNewAccount } from '../../lib/guestSession';
import { useProfile } from '../../hooks/useProfile';
import { needsPassword } from '../../lib/account';
import { openDirections } from '../../lib/directions';

const MENU_ITEMS = [
  // Only while there's another store to change to (lib/launch.ts).
  ...(canChangeStore ? [{ label: 'Change Location', icon: 'location-outline', route: '/(main)' }] : []),
  { label: 'Notifications', icon: 'notifications-outline', route: '/(main)/settings' },
  { label: 'Customer Support', icon: 'help-buoy-outline', route: '/(main)/customer-support' },
  { label: 'Privacy Policy', icon: 'shield-checkmark-outline', route: '/(main)/privacy' },
  { label: 'Terms & Legal', icon: 'document-text-outline', route: '/(main)/legal' },
];

// A plain https link rather than the instagram:// scheme -- both iOS and
// Android hand instagram.com links to the Instagram app when it's installed
// (and open the browser when it isn't), with no extra app config needed.
const INSTAGRAM_URL = 'https://www.instagram.com/al_paninos/';

export default function MoreScreen() {
  const router = useRouter();
  const { session } = useAuthStore();
  const isAnonymous = session?.user?.is_anonymous ?? false;
  const { data: locations } = useLocations();
  const hasCartItems = useCartStore((state) => state.items.length > 0);

  // A tab stays mounted, so it would otherwise reopen wherever it was left.
  const scrollRef = useRef<ScrollView>(null);
  useFocusEffect(
    useCallback(() => {
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    }, [])
  );
  const [setupVisible, setSetupVisible] = useState(false);
  // 'upgrade' for a guest creating an account; 'finish' for an account that
  // still has no password (see lib/account.ts).
  const [setupMode, setSetupMode] = useState<'upgrade' | 'finish'>('upgrade');
  const { data: profile } = useProfile();

  const signOutToLogin = () => signOutToLoginScreen(router);

  // Signing out of an anonymous session is irreversible (there's no way to
  // log back into it), so it confirms first.
  const handleGuestSignOut = () => {
    Alert.alert(
      'End Guest Session?',
      "Signing out ends this guest session for good -- anything tied to it won't be viewable again afterward. Create an account above if you want to keep it.",
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Sign Out', style: 'destructive', onPress: signOutToLogin },
      ]
    );
  };

  // For signed-in accounts. One that never set a password (a guest who
  // verified their email at checkout) couldn't sign back in afterward, so
  // it's offered the chance to set one first.
  const handleSignOut = () => {
    if (needsPassword(session?.user)) {
      Alert.alert(
        "You Haven't Set a Password",
        "Without one you won't be able to sign back in to this account and its orders and points. Set a password first?",
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Sign Out Anyway', style: 'destructive', onPress: signOutToLogin },
          {
            text: 'Set a Password',
            onPress: () => {
              setSetupMode('finish');
              setSetupVisible(true);
            },
          },
        ]
      );
      return;
    }
    Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: signOutToLogin },
    ]);
  };

  const handleAccountCreated = () => {
    setSetupVisible(false);
    welcomeNewAccount(router);
  };

  return (
    <View className="flex-1 bg-[#FAF6F0] pt-14 px-4">
      <Text className="text-2xl font-display-bold text-[#1C1917] mb-3 mt-1 ml-1.5">More</Text>

      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: hasCartItems ? 96 : 32 }}
      >
        {isAnonymous && (
          <GuestJoinCard
            onCreate={() => {
              setSetupMode('upgrade');
              setSetupVisible(true);
            }}
            onSignIn={() => confirmSwitchToExistingAccount(router)}
          />
        )}

        {!!locations?.length && (
          <>
            <Text className="text-[13px] font-inter-bold uppercase tracking-wider text-stone-500 mb-2 px-1">
              Our Stores
            </Text>
            {locations.map((location: any) => {
              // Not open yet: just its name and COMING SOON (lib/launch.ts).
              if (isComingSoon(location)) {
                return (
                  <View key={location.id} className="bg-white rounded-2xl border border-stone-200 shadow-sm p-5 mb-3 items-center">
                    <Text className="text-base font-inter-bold text-[#1C1917] text-center">Al Panino's {location.name}</Text>
                    <View
                      style={{
                        marginTop: 10,
                        borderWidth: 2.5,
                        borderColor: '#A61C14',
                        borderRadius: 8,
                        paddingHorizontal: 14,
                        paddingVertical: 4,
                        transform: [{ rotate: '-2deg' }],
                      }}
                    >
                      <Text className="font-display-bold text-[#A61C14] text-lg" style={{ letterSpacing: 2 }}>
                        COMING SOON
                      </Text>
                    </View>
                  </View>
                );
              }
              // Same wording as Home's store cards: "Open until 9PM",
              // "Opens tomorrow at 11AM"...
              const status = storeStatus(location.hours);
              const open = status.open;

              return (
                <View key={location.id} className="bg-white rounded-2xl border border-stone-200 shadow-sm p-4 mb-3">
                  <View className="flex-row items-start">
                    <View className="w-10 h-10 rounded-xl bg-[#FAF6F0] items-center justify-center mr-3">
                      <Ionicons name="storefront" size={19} color="#A61C14" />
                    </View>
                    <View className="flex-1">
                      <Text className="text-base font-inter-bold text-[#1C1917]">Al Panino's {location.name}</Text>
                      {!!location.address && (
                        <Text className="text-stone-500 text-[13px] mt-0.5">{location.address}</Text>
                      )}
                    </View>
                  </View>

                  <View className="flex-row items-center justify-between mt-3 pt-2.5 border-t border-stone-100">
                    <View className="flex-row items-center flex-1 mr-2">
                      <View className={`w-2 h-2 rounded-full mr-1.5 ${open ? 'bg-emerald-500' : 'bg-amber-400'}`} />
                      <Text
                        className={`text-[13px] font-inter-semibold ${open ? 'text-emerald-700' : 'text-stone-600'}`}
                        numberOfLines={1}
                      >
                        {status.label || (open ? 'Open now' : 'Closed')}
                      </Text>
                    </View>

                    {!!location.address && (
                      <TouchableOpacity
                        onPress={() => openDirections(location.address)}
                        className="flex-row items-center bg-[#FAF6F0] border border-stone-200 px-3 py-1.5 rounded-full active:bg-stone-100"
                      >
                        <Ionicons name="navigate-outline" size={13} color="#A61C14" />
                        <Text className="text-[#A61C14] font-inter-bold text-[13px] ml-1">Directions</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                  <SpecialHours hours={location.hours} />
                </View>
              );
            })}
            <View className="h-1" />
          </>
        )}

        {/* Same rows as the Profile tab's Account list */}
        <Text className="text-[13px] font-inter-bold uppercase tracking-wider text-stone-500 mb-2 mt-2 px-1">
          Help & Info
        </Text>
        <View className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-hidden mb-3">
          {MENU_ITEMS.map((item, index) => (
            <MoreRow
              key={item.label}
              icon={item.icon}
              label={item.label}
              onPress={() => router.push(item.route as any)}
              last={index === MENU_ITEMS.length - 1}
            />
          ))}
        </View>

        <Text className="text-[13px] font-inter-bold uppercase tracking-wider text-stone-500 mb-2 mt-3 px-1">
          Follow Us
        </Text>
        <View className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-hidden mb-3">
          <MoreRow
            icon="logo-instagram"
            label="Instagram"
            detail="@al_paninos"
            trailing="open-outline"
            onPress={() =>
              Linking.openURL(INSTAGRAM_URL).catch(() => Alert.alert("Couldn't open Instagram", 'Please try again.'))
            }
            last
          />
        </View>

        {isAnonymous && (
          <TouchableOpacity
            onPress={handleGuestSignOut}
            activeOpacity={0.7}
            className="flex-row items-center justify-center py-4 mt-1"
          >
            <Ionicons name="log-out-outline" size={19} color="#A61C14" />
            <Text className="text-[#A61C14] font-inter-bold text-base ml-1.5">End Guest Session</Text>
          </TouchableOpacity>
        )}

        {!!session && !isAnonymous && (
          <TouchableOpacity
            onPress={handleSignOut}
            activeOpacity={0.7}
            className="flex-row items-center justify-center py-4 mt-1"
          >
            <Ionicons name="log-out-outline" size={19} color="#A61C14" />
            <Text className="text-[#A61C14] font-inter-bold text-base ml-1.5">Sign Out</Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      <AccountSetupSheet
        visible={setupVisible}
        mode={setupMode}
        initialValues={
          setupMode === 'finish'
            ? { firstName: profile?.first_name, lastName: profile?.last_name, phone: profile?.phone }
            : undefined
        }
        onClose={() => setSetupVisible(false)}
        onDone={
          setupMode === 'upgrade'
            ? handleAccountCreated
            : () => {
                setSetupVisible(false);
                Alert.alert("You're All Set!", 'You can now sign out and sign back in anytime with your email and password.');
              }
        }
      />
    </View>
  );
}

// One row of a list -- the same look as the Profile tab's Account rows.
function MoreRow({
  icon,
  label,
  detail,
  trailing = 'chevron-forward',
  onPress,
  last,
}: {
  icon: string;
  label: string;
  detail?: string;
  trailing?: string;
  onPress: () => void;
  last?: boolean;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.7}
      className={`flex-row items-center px-4 py-3.5 ${last ? '' : 'border-b border-stone-100'}`}
    >
      <View className="w-9 h-9 rounded-xl bg-[#FAF6F0] items-center justify-center mr-3">
        <Ionicons name={icon as any} size={18} color="#A61C14" />
      </View>
      <View className="flex-1 mr-2">
        <Text className="text-[15px] font-inter-semibold text-[#1C1917]">{label}</Text>
        {!!detail && <Text className="text-[13px] text-[#78716C] mt-0.5">{detail}</Text>}
      </View>
      <Ionicons name={trailing as any} size={18} color="#A8A29E" />
    </TouchableOpacity>
  );
}
