import { Platform } from 'react-native'
import { useHeaderHeight } from 'expo-router/react-navigation'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

/**
 * `contentInset` for the "automatic"-inset scroll view of a screen using `ownHeaderScreenOptions`.
 *
 * On iOS that screen keeps an empty native bar, which "automatic" insets would leave room for.
 * This takes the bar's height back off, so the screen's own header band starts under the status bar.
 */
export function useOwnHeaderInset(): { top: number } | undefined {
  const headerHeight = useHeaderHeight()
  const { top } = useSafeAreaInsets()
  if (Platform.OS !== 'ios') return undefined
  return { top: -Math.max(headerHeight - top, 0) }
}
