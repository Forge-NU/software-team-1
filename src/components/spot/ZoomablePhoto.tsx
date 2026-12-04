import { useState } from 'react';
import { StyleSheet } from 'react-native';
import {
  GestureDetector,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

interface ZoomablePhotoProps {
  uri: string;
  width: number;
  height: number;
  /** Called with true when the photo is zoomed in and false when it's back to fit. */
  onZoomChange: (zoomed: boolean) => void;
}

const MAX_ZOOM = 4;
/** How far a double tap zooms in. */
const DOUBLE_TAP_ZOOM = 2.5;

/** Keeps a zoomed photo covering the screen: it can't be panned past its own edges. */
function clampPan(offset: number, scale: number, size: number) {
  'worklet';
  const max = (size * (scale - 1)) / 2;
  return Math.min(max, Math.max(-max, offset));
}

/**
 * A full-screen photo that can be pinched (up to 4x) or double-tapped to zoom, and dragged
 * around while zoomed. Double-tap again, or pinch back out, to fit it to the screen.
 */
export default function ZoomablePhoto({ uri, width, height, onZoomChange }: ZoomablePhotoProps) {
  const [zoomed, setZoomed] = useState(false);
  const scale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  /** Where the last gesture left things, so the next one carries on from there. */
  const start = useSharedValue({ scale: 1, x: 0, y: 0 });

  const reportZoom = (value: boolean) => {
    setZoomed(value);
    onZoomChange(value);
  };

  /** Eases into the nearest allowed zoom and position, and remembers it. */
  const settle = (targetScale: number, targetX: number, targetY: number) => {
    'worklet';
    const s = Math.min(Math.max(targetScale, 1), MAX_ZOOM);
    const next = { scale: s, x: clampPan(targetX, s, width), y: clampPan(targetY, s, height) };
    scale.value = withTiming(next.scale);
    x.value = withTiming(next.x);
    y.value = withTiming(next.y);
    start.value = next;
    scheduleOnRN(reportZoom, s > 1);
  };

  /** Where the pinch started, from the photo's centre. */
  const pinchFrom = useSharedValue({ x: 0, y: 0 });

  // Zooms around the point between the fingers: whatever was under them stays under them,
  // and follows them if they move
  const pinch = usePinchGesture({
    onActivate: (event) => {
      pinchFrom.value = { x: event.focalX - width / 2, y: event.focalY - height / 2 };
    },
    onUpdate: (event) => {
      const from = pinchFrom.value;
      scale.value = start.value.scale * event.scale;
      x.value = event.focalX - width / 2 - event.scale * (from.x - start.value.x);
      y.value = event.focalY - height / 2 - event.scale * (from.y - start.value.y);
    },
    onDeactivate: () => settle(scale.value, x.value, y.value),
  });

  // Only while zoomed; otherwise drags go to paging between photos and swipe-to-close
  const pan = usePanGesture({
    enabled: zoomed,
    // One finger; two-finger moves are the pinch's
    maxPointers: 1,
    onUpdate: (event) => {
      x.value = start.value.x + event.translationX;
      y.value = start.value.y + event.translationY;
    },
    onDeactivate: () => settle(scale.value, x.value, y.value),
  });

  // Zooms in on the spot that was tapped, or back out to fit
  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onActivate: (event) => {
      if (start.value.scale > 1) settle(1, 0, 0);
      else
        settle(
          DOUBLE_TAP_ZOOM,
          (width / 2 - event.x) * (DOUBLE_TAP_ZOOM - 1),
          (height / 2 - event.y) * (DOUBLE_TAP_ZOOM - 1)
        );
    },
  });

  const gestures = useSimultaneousGestures(pinch, pan, doubleTap);

  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: scale.value }],
  }));

  return (
    <GestureDetector gesture={gestures}>
      <Animated.Image
        source={{ uri }}
        style={[styles.photo, { width, height }, style]}
        resizeMode="contain"
      />
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  photo: {
    flexShrink: 0,
  },
});
