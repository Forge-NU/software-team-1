import { useCallback } from 'react';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';

import { useAuth } from '@/context/AuthContext';
import { useCheckIn } from '@/context/CheckInContext';
import { openDirections } from '@/lib/openDirections';
import { checkInHref } from '@/navigation/CheckInRoutes';
import PhotoGalleryScreen from '@/screens/PhotoGalleryScreen';
import SpotDetailScreen from '@/screens/SpotDetailScreen';

/**
 * Spot detail and its photos, shared by every tab that opens a spot, so the spot is
 * pushed in the tab you're in and the tab bar stays visible. Each tab's stack has thin
 * route files (spot/[id].tsx, spot/photos/[id].tsx) that render these with its `base`.
 */
export type TabBase = '' | '/feed' | '/saved' | '/profile';

/** Path to a spot inside a tab, e.g. spotHref('/profile', 3) → "/profile/spot/3". */
export function spotHref(base: TabBase, locationId: number) {
  return `${base}/spot/${locationId}` as const;
}

/** Path to someone's profile inside a tab (see src/navigation/UserRoutes.tsx). */
export function userHref(base: TabBase, userId: string) {
  return `${base}/user/${userId}` as const;
}

/**
 * Opens someone's profile in this tab. Your own name goes to the Profile tab instead,
 * since that's the full version of your profile (the shared one is for other people).
 */
export function useOpenUser(base: TabBase) {
  const router = useRouter();
  const { session } = useAuth();
  const myId = session?.user.id;

  return useCallback(
    (userId: string) => {
      if (userId === myId) router.navigate('/profile');
      else router.push(userHref(base, userId));
    },
    [router, base, myId],
  );
}

export function SpotDetailRoute({ base }: { base: TabBase }) {
  const router = useRouter();
  const { startAt } = useCheckIn();
  const openUser = useOpenUser(base);
  const { id } = useLocalSearchParams<{ id: string }>();
  const locationId = Number(id);

  return (
    <>
      {/* No title here: SpotDetailScreen sets it to the spot's name */}
      <SpotDetailScreen
        locationId={locationId}
        onBack={router.back}
        onSeeAllPhotos={(_, photoId) =>
          router.push(`${base}/spot/photos/${locationId}${photoId ? `?photoId=${photoId}` : ''}`)
        }
        // Starts a fresh check-in at this spot, pushed in this tab
        onCheckIn={(_, name) => {
          startAt({ locationId, name, seatingId: null });
          router.push(checkInHref(base));
        }}
        onGetDirections={openDirections}
        onOpenUser={openUser}
      />
    </>
  );
}

export function SpotPhotosRoute() {
  const router = useRouter();
  const { id, photoId } = useLocalSearchParams<{ id: string; photoId?: string }>();

  return (
    <>
      {/* No title here: PhotoGalleryScreen sets it to the spot's name */}
      <PhotoGalleryScreen
        locationId={Number(id)}
        initialPhotoId={photoId ? Number(photoId) : undefined}
        onBack={router.back}
      />
    </>
  );
}
