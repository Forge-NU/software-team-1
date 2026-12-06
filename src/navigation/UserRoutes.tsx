import { useCallback, useState } from 'react';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';

import { spotHref, userHref, type TabBase } from '@/navigation/SpotRoutes';
import FriendsScreen from '@/screens/FriendsScreen';
import UserProfileScreen from '@/screens/UserProfileScreen';
import type { PublicProfile } from '@/types/profile';

/**
 * Someone's profile, shared by every tab that shows people (Profile's friends list, and
 * the authors of updates in Feed and Spot detail), so it's pushed in the tab you're in.
 * Each tab has a thin user/[id].tsx route that renders this with its `base`; link to it with userHref.
 */
export function UserProfileRoute({ base }: { base: TabBase }) {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [title, setTitle] = useState('Profile');
  const onLoaded = useCallback((profile: PublicProfile) => setTitle(profile.name), []);

  return (
    <>
      <Stack.Screen options={{ title }} />
      <UserProfileScreen
        userId={id}
        onOpenSpot={(locationId) => router.push(spotHref(base, locationId))}
        onLoaded={onLoaded}
      />
    </>
  );
}

/** Search, requests and friends. Only the Profile tab has it, at /profile/friends. */
export function FriendsRoute() {
  const router = useRouter();
  const { search } = useLocalSearchParams<{ search?: string }>();

  return (
    <>
      <Stack.Screen options={{ title: 'Friends' }} />
      <FriendsScreen
        onOpenUser={(userId) => router.push(userHref('/profile', userId))}
        autoFocusSearch={search === '1'}
      />
    </>
  );
}
