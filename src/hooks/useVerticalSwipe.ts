import { usePanGesture } from 'react-native-gesture-handler';
import { useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

/** How far (points) or how fast (points/s) a vertical swipe must go to count. */
const SWIPE_DISTANCE = 120;
const SWIPE_VELOCITY = 800;

/**
 * A swipe up or down. `offsetY` follows the finger; once the swipe goes far or fast enough,
 * it slides on `travel` points in that direction and calls `onSwiped`, otherwise it springs
 * back. Only claims vertical drags, so sideways swipes still reach a list behind it.
 */
export function useVerticalSwipe(travel: number, onSwiped: () => void, enabled = true) {
  const offsetY = useSharedValue(0);

  const gesture = usePanGesture({
    enabled,
    // One finger only, so a pinch to zoom isn't taken for a swipe
    maxPointers: 1,
    activeOffsetY: [-15, 15],
    failOffsetX: [-15, 15],
    onUpdate: (event) => {
      offsetY.value = event.translationY;
    },
    onDeactivate: (event) => {
      const { translationY, velocityY } = event;
      const flung =
        Math.abs(translationY) > SWIPE_DISTANCE ||
        (Math.abs(velocityY) > SWIPE_VELOCITY && Math.sign(velocityY) === Math.sign(translationY));

      offsetY.value = flung
        ? withTiming(Math.sign(translationY) * travel, { duration: 180 }, (finished) => {
            // Skipped if a new drag cut the slide short, so it doesn't close or advance by mistake
            if (finished) scheduleOnRN(onSwiped);
          })
        : withSpring(0);
    },
  });

  return { gesture, offsetY };
}
