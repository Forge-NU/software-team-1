import React, { useEffect, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { interpolate, useAnimatedStyle } from 'react-native-reanimated';
import { Feather } from '@expo/vector-icons';

import { useVerticalSwipe } from '../../hooks/useVerticalSwipe';
import { formatTimeAgo } from '../../lib/formatTime';
import type { RecentPhoto } from '../../lib/posts';
import { authorName } from '../../lib/spotFormat';
import { createStyles, spacing, typography, useColors } from '../../theme';
import ZoomablePhoto from './ZoomablePhoto';
import { Avatar } from '../ui';

/**
 * A posted photo, or one still being checked in (only an id and url), which shows without
 * the author bar.
 */
export type ViewerPhoto = Pick<RecentPhoto, 'photo_id' | 'url'> &
  Partial<Pick<RecentPhoto, 'created_at' | 'author_name' | 'author_avatar_url' | 'caption'>>;

interface PhotoViewerProps {
  photos: ViewerPhoto[];
  /** The photo to show, or null when the viewer is closed. */
  startIndex: number | null;
  onClose: () => void;
  /** Called when the viewer is swiped to another photo, so the screen behind can follow. */
  onIndexChange?: (index: number) => void;
}

/**
 * Photos full screen on black. Swipe sideways between them; who posted each is along the bottom.
 * Pinch or double-tap to zoom. Swipe up or down to close, or tap the X.
 */
export default function PhotoViewer({
  photos,
  startIndex,
  onClose,
  onIndexChange,
}: PhotoViewerProps) {
  const colors = useColors();
  const styles = useStyles();
  const { width, height } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  const [index, setIndex] = useState(startIndex ?? 0);
  /** While a photo is zoomed in, drags pan around it instead of paging or closing. */
  const [zoomed, setZoomed] = useState(false);
  // Swiping up or down slides the photo off screen and closes the viewer.
  // dragY is how far it's been dragged up (negative) or down.
  const { gesture: swipeToClose, offsetY: dragY } = useVerticalSwipe(height, onClose, !zoomed);

  useEffect(() => {
    if (startIndex !== null) {
      setIndex(startIndex);
      setZoomed(false);
      dragY.value = 0;
    }
  }, [startIndex]);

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
                scrollEnabled={!zoomed}
                showsHorizontalScrollIndicator={false}
                initialScrollIndex={startIndex}
                getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
                onMomentumScrollEnd={(event) => {
                  const next = Math.round(event.nativeEvent.contentOffset.x / width);
                  setIndex(next);
                  onIndexChange?.(next);
                }}
                renderItem={({ item }) => (
                  <ZoomablePhoto
                    uri={item.url}
                    width={width}
                    height={height}
                    onZoomChange={setZoomed}
                  />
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
            <Feather name="x" size={22} color={colors.textOnMedia} />
          </Pressable>
        </Animated.View>

        {/* Hidden while zoomed, so it doesn't cover the photo; not posted yet, so no author */}
        {photo?.created_at && !zoomed && (
          <Animated.View
            pointerEvents="none"
            style={[styles.info, { paddingBottom: bottom + spacing.md }, chromeStyle]}
          >
            <View style={styles.authorRow}>
              <Avatar name={authorName(photo.author_name)} uri={photo.author_avatar_url} size={28} />
              <Text style={styles.author}>
                {authorName(photo.author_name)} · {formatTimeAgo(photo.created_at)}
              </Text>
            </View>
            {photo.caption ? <Text style={styles.caption}>{photo.caption}</Text> : null}
          </Animated.View>
        )}
      </GestureHandlerRootView>
    </Modal>
  );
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
  },
  count: {
    ...typography.label,
    color: colors.textOnMedia,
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
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  author: {
    ...typography.label,
    color: colors.textOnMedia,
  },
  caption: {
    ...typography.bodySmall,
    color: colors.textOnMedia,
  },
}));
