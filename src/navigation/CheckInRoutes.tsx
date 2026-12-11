import { Stack, useRouter } from 'expo-router';

import { useCheckIn } from '@/context/CheckInContext';
import { useProfile } from '@/context/ProfileContext';
import ConfirmationStep from '@/screens/checkIn/ConfirmationStep';
import DetailsStep from '@/screens/checkIn/DetailsStep';
import PhotoStep from '@/screens/checkIn/PhotoStep';
import { spotHref, type TabBase } from '@/navigation/SpotRoutes';

/**
 * Check in: photo → details → done, pushed on top of Spot Detail in the tab you're in.
 * Each tab's stack has thin route files (check-in/index.tsx, details.tsx, done.tsx) that
 * render these with its `base`. Answers live in the tab's CheckInProvider (see TabStack).
 */
export function checkInHref(base: TabBase) {
  return `${base}/check-in` as const;
}

export function CheckInPhotoRoute({ base }: { base: TabBase }) {
  const router = useRouter();
  const { spot, photos, addPhotos, removePhoto } = useCheckIn();

  return (
    <>
      <Stack.Screen options={{ title: 'Photos' }} />
      {spot && (
        <PhotoStep
          spotName={spot.name}
          photos={photos}
          onAdd={addPhotos}
          onRemove={removePhoto}
          onNext={() => router.push(`${checkInHref(base)}/details`)}
        />
      )}
    </>
  );
}

export function CheckInDetailsRoute({ base }: { base: TabBase }) {
  const router = useRouter();
  const checkIn = useCheckIn();
  const { spot, photos, submitting } = checkIn;

  return (
    <>
      {/* No leaving mid-upload */}
      <Stack.Screen options={{ title: 'Conditions', headerBackVisible: !submitting, gestureEnabled: !submitting }} />
      {spot && photos.length > 0 && (
        <DetailsStep
          spotName={spot.name}
          photos={photos}
          crowding={checkIn.crowding}
          noise={checkIn.noise}
          outlets={checkIn.outlets}
          note={checkIn.note}
          anonymous={checkIn.anonymous}
          onCrowding={checkIn.setCrowding}
          onNoise={checkIn.setNoise}
          onOutlets={checkIn.setOutlets}
          onNote={checkIn.setNote}
          onAnonymous={checkIn.setAnonymous}
          // The photo step is right below this one
          onEditPhotos={() => router.back()}
          onSubmit={async () => {
            if (await checkIn.submit()) router.push(`${checkInHref(base)}/done`);
          }}
          submitting={submitting}
          progress={checkIn.progress}
          submitError={checkIn.submitError}
        />
      )}
    </>
  );
}

export function CheckInDoneRoute({ base }: { base: TabBase }) {
  const router = useRouter();
  const { posted, reset } = useCheckIn();
  const { profile } = useProfile();

  // No post while the flow is being reset and this screen pops away
  if (!posted) return null;
  const spot = spotHref(base, posted.location.locationId);

  // Pops the check-in screens back to the spot it started from, then clears the answers
  const leave = () => {
    router.dismissTo(spot);
    reset();
  };

  return (
    <>
      {/* Already posted, so there's nothing to go back to */}
      <Stack.Screen options={{ title: 'Update posted', headerBackVisible: false, gestureEnabled: false }} />
      <ConfirmationStep
        posted={posted}
        displayName={profile?.displayName ?? null}
        // Replaced so the spot reloads and shows the new update
        onViewSpot={() => {
          leave();
          router.replace(spot);
        }}
        onBackToExplore={() => {
          leave();
          if (base === '') router.dismissAll();
          else router.navigate('/');
        }}
      />
    </>
  );
}
