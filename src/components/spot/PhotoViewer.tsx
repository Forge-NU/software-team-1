import React, { useEffect, useState } from 'react';
import {
  FlatList,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  GestureDetector,
  GestureHandlerRootView,
  usePanGesture,
} from 'react-native-gesture-handler';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Feather } from '@expo/vector-icons';

import { formatTimeAgo } from '../../lib/formatTime';
import type { RecentPhoto } from '../../lib/posts';
import { colors, spacing, typography } from '../../theme';

interface PhotoViewerProps {
  photos: RecentPhoto[];
  /** The photo to show, or null when the viewer is closed. */
  startIndex: number | null;
  onClose: () => void;
}

/** How far (points) or how fast (points/s) a vertical swipe must go to close the viewer. */
const DISMISS_DISTANCE = 120;
const DISMISS_VELOCITY = 800;

/**
 * Photos full screen on black. Swipe sideways between them; who posted each is along the bottom.
 * Swipe up or down to close, or tap the X.
 */
export default function PhotoViewer({ photos, startIndex, onClose }: PhotoViewerProps) {
  const { width, height } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  const [index, setIndex] = useState(startIndex ?? 0);
  /** How far the photo has been dragged up (negative) or down. */
  const dragY = useSharedValue(0);

  useEffect(() => {
    if (startIndex !== null) {
      setIndex(startIndex);
      dragY.value = 0;
    }
  }, [startIndex]);

  // Only claims vertical drags, so sideways swipes still page between photos.
  const swipeToClose = usePanGesture({
    activeOffsetY: [-15, 15],
    failOffsetX: [-15, 15],
    onUpdate: (event) => {
      dragY.value = event.translationY;
    },
    onDeactivate: (event) => {
      const { translationY, velocityY } = event;
      const flungAway =
        Math.abs(translationY) > DISMISS_DISTANCE ||
        (Math.abs(velocityY) > DISMISS_VELOCITY && Math.sign(velocityY) === Math.sign(translationY));

      if (flungAway) {
        // Slide the rest of the way off screen in the swipe's direction, then close.
        dragY.value = withTiming(Math.sign(translationY) * height, { duration: 180 }, () =>
          scheduleOnRN(onClose)
        );
      } else {
        dragY.value = withSpring(0);
      }
    },
  });

  const photoStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: dragY.value }],
  }));

  // The black fades as the photo is dragged away, showing the gallery behind it.
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(Math.abs(dragY.value), [0, height / 2], [1, 0], 'clamp'),
  }));

  // The count, X and author info hide as soon as a drag starts.
  const chromeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(Math.abs(dragY.value), [0, 60], [1, 0], 'clamp'),
  }));

  const photo = photos[index];

  return (
    <Modal
      visible={startIndex !== null}
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
      transparent
    >
      {/* A Modal is outside the app's root view, so gestures need their own root here */}
      <GestureHandlerRootView style={styles.fill}>
        <Animated.View style={[styles.backdrop, backdropStyle]} />

        {startIndex !== null && (
          <GestureDetector gesture={swipeToClose}>
            <Animated.View style={[styles.fill, photoStyle]}>
              <FlatList
                data={photos}
                keyExtractor={(item) => String(item.photo_id)}
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                initialScrollIndex={startIndex}
                getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
                onMomentumScrollEnd={(event) =>
                  setIndex(Math.round(event.nativeEvent.contentOffset.x / width))
                }
                renderItem={({ item }) => (
                  <Image source={{ uri: item.url }} style={{ width }} resizeMode="contain" />
                )}
              />
            </Animated.View>
          </GestureDetector>
        )}

        <Animated.View style={[styles.topBar, { top: top + spacing.xs }, chromeStyle]}>
          <Text style={styles.count}>
            {index + 1} of {photos.length}
          </Text>
          <Pressable
            onPress={onClose}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Close photo"
            style={styles.close}
          >
            <Feather name="x" size={22} color={colors.textOnPrimary} />
          </Pressable>
        </Animated.View>

        {photo && (
          <Animated.View
            pointerEvents="none"
            style={[styles.info, { paddingBottom: bottom + spacing.md }, chromeStyle]}
          >
            <Text style={styles.author}>
              {photo.author_name || 'Anonymous'} · {formatTimeAgo(photo.created_at)}
            </Text>
            {photo.caption ? <Text style={styles.caption}>{photo.caption}</Text> : null}
          </Animated.View>
        )}
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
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
  },
  count: {
    ...typography.label,
    color: colors.textOnPrimary,
  },
  close: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  info: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.xxs,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  author: {
    ...typography.label,
    color: colors.textOnPrimary,
  },
  caption: {
    ...typography.bodySmall,
    color: colors.textOnPrimary,
  },
});
