import { Stack, useRouter } from 'expo-router';

import { spotHref } from '@/navigation/SpotRoutes';
import SavedScreen from '@/screens/SavedScreen';
import { ownHeaderScreenOptions } from '@/theme/navigation';

export default function SavedRoute() {
  const router = useRouter();

  return (
    <>
      {/* Saved draws its own header band with the wordmark and stats */}
      <Stack.Screen options={ownHeaderScreenOptions('Saved')} />
      <SavedScreen
        onOpenSpot={(id) => router.push(spotHref('/saved', id))}
        onFindSpots={() => router.navigate('/')}
      />
    </>
  );
}
