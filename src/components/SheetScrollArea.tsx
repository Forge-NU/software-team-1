import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useBottomSheetGestureHandlers } from '@gorhom/bottom-sheet';
import {
    Gesture,
    GestureDetector,
    type GestureStateChangeEvent,
    type GestureUpdateEvent,
    type PanGestureChangeEventPayload,
    type PanGestureHandlerEventPayload,
} from 'react-native-gesture-handler';
import Animated, {
    measure,
    runOnJS,
    scrollTo,
    useAnimatedRef,
    useAnimatedScrollHandler,
    useSharedValue,
    type SharedValue,
} from 'react-native-reanimated';

const EDGE_SLOP = 1;
/** How far the finger moves toward an edge, with the list at it, before the sheet takes over */
const HANDOFF_DISTANCE = 2;

type PanEvent = GestureStateChangeEvent<PanGestureHandlerEventPayload>;
type PanChangeEvent = GestureUpdateEvent<PanGestureHandlerEventPayload & PanGestureChangeEventPayload>;

interface SheetScrollAreaProps {
    /** gorhom's animatedIndex */
    animatedIndex: SharedValue<number>;
    maxIndex: number;
    sheetDragEnabled?: boolean;
    style?: StyleProp<ViewStyle>;
    contentContainerStyle?: StyleProp<ViewStyle>;
    keyboardShouldPersistTaps?: 'always' | 'never' | 'handled';
    keyboardDismissMode?: 'none' | 'on-drag' | 'interactive';
    children: ReactNode;
    /** Called once each time the list scrolls within `endReachedThreshold` of its end, e.g. to show more */
    onEndReached?: () => void;
    /** Distance from the end, in points. Defaults to about a screen of cards */
    endReachedThreshold?: number;
    /** Scrolls back to the top whenever this changes, e.g. when the list starts over */
    scrollResetKey?: unknown;
}

/**
 * Scroll view for a gorhom sheet with content panning off. It scrolls at any sheet height, and hands
 * the drag to the sheet once the finger pushes past the list's top or bottom (flings never do).
 * Must be inside the BottomSheet.
 */
export default function SheetScrollArea({
    animatedIndex,
    maxIndex,
    sheetDragEnabled = true,
    style,
    contentContainerStyle,
    keyboardShouldPersistTaps,
    keyboardDismissMode,
    children,
    onEndReached,
    endReachedThreshold = 600,
    scrollResetKey,
}: SheetScrollAreaProps) {
    const { handlePanGestureHandler } = useBottomSheetGestureHandlers();
    const scrollRef = useAnimatedRef<Animated.ScrollView>();

    const scrollY = useSharedValue(0);
    const viewportHeight = useSharedValue(0);
    const contentHeight = useSharedValue(0);

    // Fires once per approach to the end; re-armed when the content grows or the user scrolls back up
    const nearEnd = useSharedValue(false);
    const onEndReachedRef = useRef(onEndReached);
    onEndReachedRef.current = onEndReached;
    const callEndReached = useCallback(() => onEndReachedRef.current?.(), []);

    // Without this, a list that shrinks leaves the view at its new end, which asks for more right away
    const isFirstReset = useRef(true);
    useEffect(() => {
        if (isFirstReset.current) {
            isFirstReset.current = false;
            return;
        }
        scrollRef.current?.scrollTo({ y: 0, animated: false });
        scrollY.value = 0;
        nearEnd.value = false;
    }, [scrollResetKey, scrollRef, scrollY, nearEnd]);

    // While the sheet follows the finger, the list is held at this edge so it doesn't scroll too
    const sheetDragging = useSharedValue(false);
    const heldOffset = useSharedValue(0);
    const holding = useSharedValue(false);

    const onScroll = useAnimatedScrollHandler((event) => {
        viewportHeight.value = event.layoutMeasurement.height;
        contentHeight.value = event.contentSize.height;
        if (sheetDragging.value) {
            // scrollTo fires this handler synchronously, so guard against looping. Clamp too: as the
            // sheet grows the list does too, and its old bottom offset stops being reachable.
            if (holding.value) return;
            const target = Math.min(heldOffset.value, Math.max(0, contentHeight.value - viewportHeight.value));
            if (Math.abs(event.contentOffset.y - target) < 0.5) return;
            holding.value = true;
            scrollTo(scrollRef, 0, target, false);
            holding.value = false;
            return;
        }
        scrollY.value = event.contentOffset.y;

        const fromEnd = contentHeight.value - (event.contentOffset.y + viewportHeight.value);
        if (fromEnd < endReachedThreshold) {
            if (!nearEnd.value) {
                nearEnd.value = true;
                runOnJS(callEndReached)();
            }
        } else {
            nearEnd.value = false;
        }
    });

    const lastY = useSharedValue(0);
    const pullDown = useSharedValue(0);
    const pushUp = useSharedValue(0);
    // So a mid-drag handoff doesn't make the sheet jump by the distance already scrolled
    const translationAtHandoff = useSharedValue(0);

    const scrollGesture = Gesture.Native();

    const sheetGesture = Gesture.Pan()
        .enabled(sheetDragEnabled)
        .manualActivation(true)
        .shouldCancelWhenOutside(false)
        .simultaneousWithExternalGesture(scrollGesture)
        .onTouchesDown((event) => {
            const touch = event.allTouches[0];
            if (!touch) return;
            lastY.value = touch.absoluteY;
            // The list can be resized without scrolling, so measure it fresh
            const layout = measure(scrollRef);
            if (layout) viewportHeight.value = layout.height;
            pullDown.value = 0;
            pushUp.value = 0;
        })
        .onTouchesMove((event, manager) => {
            if (sheetDragging.value) return;
            const touch = event.allTouches[0];
            if (!touch) return;
            const dy = touch.absoluteY - lastY.value;
            lastY.value = touch.absoluteY;

            const maxScroll = Math.max(0, contentHeight.value - viewportHeight.value);
            const atTop = scrollY.value <= EDGE_SLOP;
            const atBottom = scrollY.value >= maxScroll - EDGE_SLOP;
            const canShrink = animatedIndex.value > 0.01;
            const canGrow = animatedIndex.value < maxIndex - 0.01;

            pullDown.value = atTop && canShrink && dy > 0 ? pullDown.value + dy : 0;
            pushUp.value = atBottom && canGrow && dy < 0 ? pushUp.value - dy : 0;

            if (pullDown.value >= HANDOFF_DISTANCE || pushUp.value >= HANDOFF_DISTANCE) {
                // onScroll holds the list at this offset
                heldOffset.value = pullDown.value > 0 ? 0 : maxScroll;
                sheetDragging.value = true;
                manager.activate();
            }
        })
        .onTouchesUp((_event, manager) => {
            if (!sheetDragging.value) manager.fail();
        })
        .onTouchesCancelled((_event, manager) => {
            if (!sheetDragging.value) manager.fail();
        })
        .onStart((event: PanEvent) => {
            translationAtHandoff.value = event.translationY;
            handlePanGestureHandler.handleOnStart({ ...event, translationY: 0 });
        })
        .onChange((event: PanChangeEvent) => {
            handlePanGestureHandler.handleOnChange({
                ...event,
                translationY: event.translationY - translationAtHandoff.value,
            });
        })
        .onEnd((event: PanEvent) => {
            handlePanGestureHandler.handleOnEnd({
                ...event,
                translationY: event.translationY - translationAtHandoff.value,
            });
        })
        .onFinalize((event: PanEvent) => {
            if (sheetDragging.value) {
                handlePanGestureHandler.handleOnFinalize({
                    ...event,
                    translationY: event.translationY - translationAtHandoff.value,
                });
                scrollY.value = Math.min(heldOffset.value, Math.max(0, contentHeight.value - viewportHeight.value));
            }
            sheetDragging.value = false;
        });

    return (
        <GestureDetector gesture={sheetGesture}>
            <View style={[styles.fill, style]}>
                <GestureDetector gesture={scrollGesture}>
                    <Animated.ScrollView
                        ref={scrollRef}
                        onScroll={onScroll}
                        scrollEventThrottle={16}
                        onContentSizeChange={(_w, h) => {
                            if (h > contentHeight.value) nearEnd.value = false;
                            contentHeight.value = h;
                        }}
                        contentContainerStyle={contentContainerStyle}
                        keyboardShouldPersistTaps={keyboardShouldPersistTaps}
                        keyboardDismissMode={keyboardDismissMode}
                    >
                        {children}
                    </Animated.ScrollView>
                </GestureDetector>
            </View>
        </GestureDetector>
    );
}

const styles = StyleSheet.create({
    fill: { flex: 1 },
});
