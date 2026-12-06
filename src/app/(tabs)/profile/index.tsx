import { Pressable } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';

import { spotHref } from '@/navigation/SpotRoutes';
import ProfileScreen from '@/screens/ProfileScreen';
import { colors } from '@/theme';

export default function ProfileRoute() {
  const router = useRouter();

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable
              onPress={() => router.push('/profile/friends?search=1')}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Find friends"
            >
              <Feather name="user-plus" size={22} color={colors.primaryDark} />
            </Pressable>
          ),
        }}
      />
      <ProfileScreen
        onOpenSpot={(locationId) => router.push(spotHref('/profile', locationId))}
        onOpenSettings={() => router.push('/profile/settings')}
        onOpenPreferences={() => router.push('/profile/preferences')}
        onOpenFriends={() => router.push('/profile/friends')}
        onOpenSaved={() => router.navigate('/saved')}
        onFindSpot={() => router.navigate('/')}
        // Signing out ends the session; the auth gate in app/_layout.tsx then shows sign in
        onSignedOut={() => {}}
      />
    </>
  );
}
