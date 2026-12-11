import { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { Marker, type MapMarker } from 'react-native-maps';
import { Text, type TextProps } from '@/components/ui/Text';
import { createStyles, typography } from '@/theme';
import type { MapSpot } from '@/components/MapView';

const SIZE = 20;
const OUTLINE_WIDTH = 2;
const RING_WIDTH = 3;
const LABEL_MAX_WIDTH = 100;
const LABEL_MAX_LINES = 2;
const LABEL_GAP = 2;
const HALO_WIDTH = 1.5;
const HALO_DIAGONAL = HALO_WIDTH / Math.SQRT2;
const HALO_OFFSETS = [
    [HALO_WIDTH, 0], [-HALO_WIDTH, 0], [0, HALO_WIDTH], [0, -HALO_WIDTH],
    [HALO_DIAGONAL, HALO_DIAGONAL], [-HALO_DIAGONAL, HALO_DIAGONAL],
    [HALO_DIAGONAL, -HALO_DIAGONAL], [-HALO_DIAGONAL, -HALO_DIAGONAL],
] as const;
const SHADOW_RADIUS = 3;
// Keeps the halo and shadow inside the marker, since Android crops the marker image to its bounds
const LABEL_PADDING = SHADOW_RADIUS;
const ONE_LINE_MARKER_HEIGHT = SIZE + LABEL_GAP + typography.caption.lineHeight + LABEL_PADDING;
const COLLAPSED_SIZE = 9;

interface SpotMarkerProps<T extends MapSpot> {
    location: T;
    onPress?: (location: T) => void;
}

/**
 * A map marker for a study spot, centered on the spot's coordinates.
 * Shows the location name under the pin so spots are identifiable on the map.
 * On iOS, MapKit hides markers that collide and leaves a smaller dot where there's room for one
 */
export default function SpotMarker<T extends MapSpot>(props: SpotMarkerProps<T>) {
    if (Platform.OS !== 'ios') return <FullSpotMarker {...props} />;
    return (
        <>
            <CollapsedSpotMarker {...props} />
            <FullSpotMarker {...props} />
        </>
    );
}

/**
 * Deselects the marker once tapped, since MapKit keeps showing a selected marker on top of everything,
 * which would stop a tapped dot from giving way to its full marker
 */
function useMarkerPress<T extends MapSpot>({ location, onPress }: SpotMarkerProps<T>) {
    const ref = useRef<MapMarker>(null);
    const handlePress = () => {
        ref.current?.hideCallout();
        onPress?.(location);
    };
    return { ref, handlePress };
}

/**
 * A small dot left behind when MapKit hides the full marker for lack of space.
 * It's low priority, so the full marker on top hides it whenever that one is shown
 */
function CollapsedSpotMarker<T extends MapSpot>(props: SpotMarkerProps<T>) {
    const styles = useStyles();
    const { location } = props;
    const { ref, handlePress } = useMarkerPress(props);
    // NOTE: Setting MapKit's collisionMode to none on this marker would let it always show without hiding names, but
    // react-native-maps doesn't expose it, so that needs a patched library and a custom dev build instead of Expo Go
    return (
        <Marker
            ref={ref}
            coordinate={{ latitude: location.latitude, longitude: location.longitude }}
            displayPriority="low"
            zIndex={-1}
            onPress={handlePress}
            accessibilityLabel={location.name}
        >
            <View collapsable={false} style={styles.collapsedDot} />
        </Marker>
    );
}

function FullSpotMarker<T extends MapSpot>(props: SpotMarkerProps<T>) {
    const styles = useStyles();
    const { location } = props;
    const { ref, handlePress } = useMarkerPress(props);
    // Custom marker labels only paint while tracksViewChanges is true; turn it off after
    // the first frame so Android doesn't redraw every marker every frame.
    const [tracksViewChanges, setTracksViewChanges] = useState(true);
    useEffect(() => {
        const id = setTimeout(() => setTracksViewChanges(false), 750);
        return () => clearTimeout(id);
    }, []);

    const [height, setHeight] = useState(ONE_LINE_MARKER_HEIGHT);

    return (
        <Marker
            ref={ref}
            coordinate={{ latitude: location.latitude, longitude: location.longitude }}
            anchor={{ x: 0.5, y: SIZE / 2 / height }}
            // Apple Maps ignores anchor and centers the marker on the coordinate instead
            centerOffset={{ x: 0, y: height / 2 - SIZE / 2 }}
            // Lets MapKit hide the whole marker when it collides with another
            displayPriority="high"
            tracksViewChanges={tracksViewChanges}
            onPress={handlePress}
            accessibilityLabel={location.name}
        >
            {/* iOS sizes the tap area from the first child view, so the wrapper must not be flattened away */}
            <View
                collapsable={false}
                style={styles.wrapper}
                onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
            >
                <View style={styles.outline}>
                    <View style={styles.dot} />
                </View>
                <View style={styles.labelPadding}>
                    <SpotLabel name={location.name} />
                </View>
            </View>
        </Marker>
    );
}

/** The name with a halo, since React Native can't stroke text: copies of it offset in each direction */
function SpotLabel({ name }: { name: string }) {
    const styles = useStyles();
    return (
        <View>
            <LabelText style={[styles.labelCopy, styles.labelShadow]}>{name}</LabelText>
            {HALO_OFFSETS.map(([x, y]) => (
                <LabelText
                    key={`${x},${y}`}
                    style={[styles.labelCopy, styles.labelHalo, { left: x, right: -x, top: y }]}
                >
                    {name}
                </LabelText>
            ))}
            <Text variant="caption" numberOfLines={LABEL_MAX_LINES} style={styles.label}>
                {name}
            </Text>
        </View>
    );
}

function LabelText({ style, children }: { style: TextProps['style']; children: string }) {
    const styles = useStyles();
    return (
        <Text
            variant="caption"
            numberOfLines={LABEL_MAX_LINES}
            style={[styles.label, style]}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
        >
            {children}
        </Text>
    );
}

const useStyles = createStyles((colors) => ({
    wrapper: {
        alignItems: 'center',
        maxWidth: LABEL_MAX_WIDTH + LABEL_PADDING * 1.25,
    },
    outline: {
        width: SIZE,
        height: SIZE,
        borderRadius: SIZE / 2,
        borderWidth: OUTLINE_WIDTH,
        borderColor: colors.textPrimary,
        backgroundColor: colors.surface,
        padding: RING_WIDTH,
    },
    collapsedDot: {
        width: COLLAPSED_SIZE,
        height: COLLAPSED_SIZE,
        borderRadius: COLLAPSED_SIZE / 2,
        borderWidth: 1.5,
        borderColor: colors.surface,
        backgroundColor: colors.primaryDark,
    },
    dot: {
        flex: 1,
        borderRadius: SIZE / 2,
        backgroundColor: colors.primary,
    },
    labelPadding: {
        marginTop: LABEL_GAP - LABEL_PADDING,
        padding: LABEL_PADDING,
    },
    label: {
        maxWidth: LABEL_MAX_WIDTH,
        textAlign: 'center',
        color: colors.textPrimary,
    },
    labelCopy: {
        position: 'absolute',
        left: 0,
        right: 0,
        top: 0,
    },
    labelHalo: {
        color: colors.surface,
    },
    labelShadow: {
        color: colors.surface,
        textShadowColor: `${colors.shadow}59`,
        textShadowOffset: { width: 0, height: 1 },
        textShadowRadius: SHADOW_RADIUS,
    },
}));
