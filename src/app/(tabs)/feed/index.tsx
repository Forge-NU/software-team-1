import { Stack, useRouter } from 'expo-router';

import { spotHref, useOpenUser } from '@/navigation/SpotRoutes';
import FeedScreen from '@/screens/FeedScreen';
import { ownHeaderScreenOptions } from '@/theme/navigation';

export default function FeedRoute() {
  const router = useRouter();
  const openUser = useOpenUser('/feed');

  return (
    <>
      {/* Feed draws its own header band with the wordmark, like Profile and Saved */}
      <Stack.Screen options={ownHeaderScreenOptions('Feed')} />
      <FeedScreen
        onOpenSpot={(locationId) => router.push(spotHref('/feed', locationId))}
        onOpenUser={openUser}
        // Same friend search as Profile's Find friends
        onFindFriends={() => router.push('/profile/friends?search=1')}
      />
    </>
  );
}
