import { Stack, useRouter } from 'expo-router';

import { spotHref } from '@/navigation/SpotRoutes';
import MyCheckInsScreen from '@/screens/MyCheckInsScreen';

export default function MyCheckInsRoute() {
  const router = useRouter();

  return (
    <>
      <Stack.Screen options={{ title: 'Your check-ins' }} />
      <MyCheckInsScreen
        onOpenSpot={(locationId) => router.push(spotHref('/profile', locationId))}
        onFindSpot={() => router.navigate('/')}
      />
    </>
  );
}
