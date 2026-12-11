import { Stack, useLocalSearchParams, useRouter } from 'expo-router';

import { spotHref, useOpenUser, type TabBase } from '@/navigation/SpotRoutes';
import FriendsScreen from '@/screens/FriendsScreen';
import UserProfileScreen from '@/screens/UserProfileScreen';
import { ownHeaderWithBackScreenOptions } from '@/theme/navigation';

// Until the profile loads; then UserProfileScreen titles it with their name
const profileHeaderOptions = ownHeaderWithBackScreenOptions('Profile');

/**
 * Someone's profile, shared by every tab that shows people (Profile's friends list, and
 * the authors of updates in Feed and Spot detail), so it's pushed in the tab you're in.
 * Each tab has a thin user/[id].tsx route that renders this with its `base`; link to it with userHref.
 */
export function UserProfileRoute({ base }: { base: TabBase }) {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();

  return (
    <>
      {/* The profile draws its own header band, under the native back button */}
      <Stack.Screen options={profileHeaderOptions} />
      <UserProfileScreen
        userId={id}
        onOpenSpot={(locationId) => router.push(spotHref(base, locationId))}
      />
    </>
  );
}

/** Search, requests and friends. Only the Profile tab has it, at /profile/friends. */
export function FriendsRoute() {
  const openUser = useOpenUser('/profile');
  const { search } = useLocalSearchParams<{ search?: string }>();

  return (
    <>
      <Stack.Screen options={{ title: 'Friends' }} />
      <FriendsScreen
        onOpenUser={openUser}
        autoFocusSearch={search === '1'}
      />
    </>
  );
}
