import { Stack, useRouter } from 'expo-router';

import { spotHref } from '@/navigation/SpotRoutes';
import ProfileScreen from '@/screens/ProfileScreen';
import { ownHeaderScreenOptions } from '@/theme/navigation';

export default function ProfileRoute() {
  const router = useRouter();

  return (
    <>
      {/* Profile draws its own header band with the wordmark, Find friends and Settings */}
      <Stack.Screen options={ownHeaderScreenOptions} />
      <ProfileScreen
        onOpenSpot={(locationId) => router.push(spotHref('/profile', locationId))}
        onOpenSettings={() => router.push('/profile/settings')}
        onSeeAllCheckIns={() => router.push('/profile/check-ins')}
        onOpenFriends={() => router.push('/profile/friends')}
        onFindFriends={() => router.push('/profile/friends?search=1')}
        onFindSpot={() => router.navigate('/')}
        // Signing out ends the session; the auth gate in app/_layout.tsx then shows sign in
        onSignedOut={() => {}}
      />
    </>
  );
}
