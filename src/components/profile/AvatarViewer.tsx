import React, { useEffect, useState } from 'react'
import { Modal, Pressable, StyleSheet, Text, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler'
import Animated, { interpolate, useAnimatedStyle } from 'react-native-reanimated'
import { Feather } from '@expo/vector-icons'

import { useVerticalSwipe } from '../../hooks/useVerticalSwipe'
import { createStyles, spacing, typography, useColors } from '../../theme'
import ZoomablePhoto from '../spot/ZoomablePhoto'

interface AvatarViewerProps {
  /** Whose picture it is, shown at the top. */
  name: string
  /** The picture to show, or null when the viewer is closed. */
  uri: string | null
  onClose: () => void
}

/**
 * Someone's profile picture full screen on black, like the spot photo viewer.
 * Pinch or double-tap to zoom. Swipe up or down to close, or tap the X.
 */
export default function AvatarViewer({ name, uri, onClose }: AvatarViewerProps) {
  const colors = useColors()
  const styles = useStyles()
  const { width, height } = useWindowDimensions()
  const { top } = useSafeAreaInsets()
  const [zoomed, setZoomed] = useState(false)
  const { gesture: swipeToClose, offsetY: dragY } = useVerticalSwipe(height, onClose, !zoomed)

  // Each open starts centred and unzoomed
  useEffect(() => {
    if (uri) {
      setZoomed(false)
      dragY.value = 0
    }
  }, [uri])

  const photoStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: dragY.value }],
  }))

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(Math.abs(dragY.value), [0, height / 2], [1, 0], 'clamp'),
  }))

  const chromeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(Math.abs(dragY.value), [0, 60], [1, 0], 'clamp'),
  }))

  return (
    <Modal visible={!!uri} animationType="fade" onRequestClose={onClose} statusBarTranslucent transparent>
      {/* A Modal is outside the app's root view, so gestures need their own root here */}
      <GestureHandlerRootView style={styles.fill}>
        <Animated.View style={[styles.backdrop, backdropStyle]} />

        {uri && (
          <GestureDetector gesture={swipeToClose}>
            <Animated.View
              style={[styles.fill, photoStyle]}
              accessible
              accessibilityRole="image"
              accessibilityLabel={`${name}'s profile picture`}
            >
              <ZoomablePhoto uri={uri} width={width} height={height} onZoomChange={setZoomed} />
            </Animated.View>
          </GestureDetector>
        )}

        <Animated.View style={[styles.topBar, { top: top + spacing.xs }, chromeStyle]}>
          <Text style={styles.name} numberOfLines={1}>
            {name}
          </Text>
          <Pressable
            onPress={onClose}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Close profile picture"
            style={styles.close}
          >
            <Feather name="x" size={22} color={colors.textOnMedia} />
          </Pressable>
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  )
}

const useStyles = createStyles((colors) => ({
  fill: {
    flex: 1,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.shadow,
  },
  topBar: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  name: {
    ...typography.label,
    color: colors.textOnMedia,
    flexShrink: 1,
  },
  close: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
}))
