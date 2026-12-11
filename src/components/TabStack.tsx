import type { ReactNode } from 'react';
import { Stack } from 'expo-router';

import { CheckInProvider } from '@/context/CheckInContext';

import { useStackScreenOptions } from '@/theme';

/**
 * A tab's own stack, so its root screen gets the native header (Liquid Glass on iOS 26).
 * Use it as the tab folder's _layout.tsx; the folder's index.tsx is the tab's screen.
 * Each tab keeps its own check-in answers, since the check-in is pushed in the tab it started from.
 */
export function TabStack({ title, children }: { title: string; children?: ReactNode }) {
  const stackScreenOptions = useStackScreenOptions();

  return (
    <CheckInProvider>
      <Stack screenOptions={{ ...stackScreenOptions, headerShown: true }}>
        <Stack.Screen name="index" options={{ title }} />
        {children}
      </Stack>
    </CheckInProvider>
  );
}
