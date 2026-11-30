import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Marker } from 'react-native-maps';
import { Text } from '@/components/ui/Text';
import { colors } from '@/theme/colors';
import { typography } from '@/theme/typography';
import type { MapSpot } from '@/components/MapView';

const SIZE = 30;
const OUTLINE_WIDTH = 2;
const RING_WIDTH = 3;
const LABEL_MAX_WIDTH = 120;
const LABEL_MAX_LINES = 2;
const LABEL_GAP = 2;
const LABEL_PADDING_VERTICAL = 1;
const ONE_LINE_MARKER_HEIGHT = SIZE + LABEL_GAP + typography.caption.lineHeight + LABEL_PADDING_VERTICAL * 2;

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
                <Text variant="caption" numberOfLines={LABEL_MAX_LINES} style={styles.label}>
                    {location.name}
                </Text>
            </View>
        </Marker>
    );
}

const styles = StyleSheet.create({
    wrapper: {
        alignItems: 'center',
        maxWidth: LABEL_MAX_WIDTH,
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
    label: {
        marginTop: LABEL_GAP,
        maxWidth: LABEL_MAX_WIDTH,
        textAlign: 'center',
        color: colors.textPrimary,
        backgroundColor: colors.surface,
        overflow: 'hidden',
        paddingHorizontal: 4,
        paddingVertical: LABEL_PADDING_VERTICAL,
        borderRadius: 4,
    },
});
