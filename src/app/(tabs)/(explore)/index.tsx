import { router, Stack } from 'expo-router';

import { spotHref } from '@/navigation/SpotRoutes';
import ExploreScreen from '@/screens/ExploreScreen';
import { ownHeaderScreenOptions } from '@/theme/navigation';

export default function ExploreRoute() {
  return (
    <>
      <Stack.Screen options={ownHeaderScreenOptions('Explore')} />
      <ExploreScreen
        onOpenFilters={() => router.push('/filters')}
        onOpenSpot={(id) => router.push(spotHref('', id))}
      />
    </>
  );
}
