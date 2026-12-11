import { Stack, useLocalSearchParams, useRouter } from 'expo-router';

import { spotHref, useOpenUser, type TabBase } from '@/navigation/SpotRoutes';
import FriendsScreen from '@/screens/FriendsScreen';
import UserProfileScreen from '@/screens/UserProfileScreen';
import { ownHeaderScreenOptions } from '@/theme/navigation';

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
      {/* The profile draws its own header band, with a back button on it */}
      <Stack.Screen options={ownHeaderScreenOptions} />
      <UserProfileScreen
        userId={id}
        onBack={router.back}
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
