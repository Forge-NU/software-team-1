import { useRouter } from 'expo-router';

import { spotHref, userHref } from '@/navigation/SpotRoutes';
import FeedScreen from '@/screens/FeedScreen';

export default function FeedRoute() {
  const router = useRouter();

  return (
    <FeedScreen
      onOpenSpot={(locationId) => router.push(spotHref('/feed', locationId))}
      onOpenUser={(userId) => router.push(userHref('/feed', userId))}
    />
  );
}
