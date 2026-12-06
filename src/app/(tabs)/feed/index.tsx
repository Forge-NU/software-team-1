import { useRouter } from 'expo-router';

import { spotHref, useOpenUser } from '@/navigation/SpotRoutes';
import FeedScreen from '@/screens/FeedScreen';

export default function FeedRoute() {
  const router = useRouter();
  const openUser = useOpenUser('/feed');

  return (
    <FeedScreen
      onOpenSpot={(locationId) => router.push(spotHref('/feed', locationId))}
      onOpenUser={openUser}
    />
  );
}
