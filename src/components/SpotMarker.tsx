import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Marker } from 'react-native-maps';
import { Text, type TextProps } from '@/components/ui/Text';
import { colors } from '@/theme/colors';
import { typography } from '@/theme/typography';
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

interface SpotMarkerProps<T extends MapSpot> {
    location: T;
    onPress?: (location: T) => void;
}

/**
 * A map marker for a study spot, centered on the spot's coordinates.
 * Shows the location name under the pin so spots are identifiable on the map.
 */
export default function SpotMarker<T extends MapSpot>({ location, onPress }: SpotMarkerProps<T>) {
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
            coordinate={{ latitude: location.latitude, longitude: location.longitude }}
            anchor={{ x: 0.5, y: SIZE / 2 / height }}
            // Apple Maps ignores anchor and centers the marker on the coordinate instead
            centerOffset={{ x: 0, y: height / 2 - SIZE / 2 }}
            tracksViewChanges={tracksViewChanges}
            onPress={() => onPress?.(location)}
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
                    {/* React Native can't stroke text, so the halo is copies of the label offset in each direction */}
                    <View>
                        <LabelText style={[styles.labelCopy, styles.labelShadow]}>{location.name}</LabelText>
                        {HALO_OFFSETS.map(([x, y]) => (
                            <LabelText
                                key={`${x},${y}`}
                                style={[styles.labelCopy, styles.labelHalo, { left: x, right: -x, top: y }]}
                            >
                                {location.name}
                            </LabelText>
                        ))}
                        <Text variant="caption" numberOfLines={LABEL_MAX_LINES} style={styles.label}>
                            {location.name}
                        </Text>
                    </View>
                </View>
            </View>
        </Marker>
    );
}

function LabelText({ style, children }: { style: TextProps['style']; children: string }) {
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

const styles = StyleSheet.create({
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
});
