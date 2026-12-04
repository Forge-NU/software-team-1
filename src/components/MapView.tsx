import { useEffect, useRef, type ComponentProps } from 'react';
import { Platform, StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import MapView, {
    type MapStyleElement,
    type MKPointOfInterestCategoryType,
    type Region,
    type UserLocationChangeEvent,
} from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { isSharedValue, useAnimatedProps, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import SpotMarker from '@/components/SpotMarker';
import { Text } from '@/components/ui/Text';
import { isLocationGranted, useLocationPermission } from '@/hooks/useLocationPermission';
import { colors } from '@/theme/colors';
import type { Location } from '@/types/location';
import { NU_CAMPUS } from '@/lib/exploreSource';

/** The location fields the map needs, so both Location rows and Explore results can be shown */
export type MapSpot = Pick<Location, 'location_id' | 'name' | 'latitude' | 'longitude'>;

/** Shown until the user's location is known, or if they haven't granted location access */
const DEFAULT_REGION: Region = {
    latitude: NU_CAMPUS.latitude,
    longitude: NU_CAMPUS.longitude,
    latitudeDelta: 0.03,
    longitudeDelta: 0.03,
};

/** Zoom when centered on a precise location (a few blocks) */
const PRECISE_DELTA = 0.01;
/** Minimum zoom when centered on an approximate location (roughly city level) */
const APPROXIMATE_DELTA = 0.08;
const METERS_PER_DEGREE = 111_000;

const BORDER_RADIUS = 24;

/**
 * Apple Maps places kept for finding your way around. Categories that can be study spots
 * (universities, libraries, cafes, restaurants) are left out so they don't duplicate or crowd our markers.
 */
const POINTS_OF_INTEREST: MKPointOfInterestCategoryType[] = [
    'publicTransport',
    'park',
    'landmark',
    'museum',
    'hospital',
    'stadium',
];

/** The same filter for Google Maps, which groups places differently and keeps everything not hidden here */
const GOOGLE_MAP_STYLE: MapStyleElement[] = ['poi.business', 'poi.school', 'poi.government', 'poi.place_of_worship'].map(
    (featureType) => ({ featureType, stylers: [{ visibility: 'off' }] }),
);

const AnimatedMapView = Animated.createAnimatedComponent(MapView);

interface MapViewComponentProps<T extends MapSpot> {
    locations?: T[];
    /** Defaults to filling the parent's width */
    width?: DimensionValue;
    height: DimensionValue;
    /** Additional styles for the map's container (e.g. border and shadow) */
    style?: StyleProp<ViewStyle>;
    interactive?: boolean;
    /** Defaults to true */
    rounded?: boolean;
    /** Space covered by UI over the map (e.g. a sheet), kept clear of the logo, credit and centering */
    insets?: { top?: number; bottom?: number | SharedValue<number> };
    /** Handles pressing on a location */
    onLocationPress?: (l: T) => void;
}

export default function MapViewComponent<T extends MapSpot>(props: MapViewComponentProps<T>) {
    const rounded = props.rounded ?? true;
    const top = props.insets?.top ?? 0;

    const providedBottom = props.insets?.bottom;
    const fixedBottom = useSharedValue(typeof providedBottom === 'number' ? providedBottom : 0);
    useEffect(() => {
        if (typeof providedBottom === 'number') fixedBottom.value = providedBottom;
    }, [providedBottom, fixedBottom]);
    const bottom = isSharedValue<number>(providedBottom) ? providedBottom : fixedBottom;

    // Apple Maps already pads for the safe area; Google Maps doesn't
    const safeArea = useSafeAreaInsets();
    const subtractSafeArea = !!props.insets && Platform.OS === 'ios';
    const safeTop = subtractSafeArea ? safeArea.top : 0;
    const safeBottom = subtractSafeArea ? safeArea.bottom : 0;
    const animatedMapProps = useAnimatedProps(() => ({
        mapPadding: {
            top: Math.max(0, top - safeTop),
            bottom: Math.max(0, bottom.value - safeBottom),
            left: 0,
            right: 0,
        },
    }));
    const attributionPosition = useAnimatedStyle(() => ({ bottom: bottom.value }));
    const mapRef = useRef<MapView>(null);
    const { permission } = useLocationPermission();
    // Only center on the user once, so the map doesn't jump back while they're panning
    const hasCentered = useRef(false);

    const handleUserLocationChange = (event: UserLocationChangeEvent) => {
        const coordinate = event.nativeEvent.coordinate;
        if (hasCentered.current || !coordinate) return;
        hasCentered.current = true;

        // Approximate locations can be several km off, so zoom out enough to cover that area
        const delta = permission === 'approximate'
            ? Math.max(APPROXIMATE_DELTA, (coordinate.accuracy / METERS_PER_DEGREE) * 2.5)
            : PRECISE_DELTA;

        mapRef.current?.animateToRegion({
            latitude: coordinate.latitude,
            longitude: coordinate.longitude,
            latitudeDelta: delta,
            longitudeDelta: delta,
        }, 400);
    };

    // TODO: Prompt for location permission if not granted and possible

    // Two wrappers: the outer one carries size, border and shadow, and the inner one clips the map to the rounded corners
    // NOTE: They can't be combined, since clipping on iOS also hides the shadow, and Android map views ignore borderRadius on themselves
    return (
        <View
            style={[
                styles.container,
                !rounded && styles.square,
                { width: props.width ?? '100%', height: props.height },
                props.style,
            ]}
        >
            <View style={[styles.clip, !rounded && styles.square]}>
                <AnimatedMapView
                    ref={mapRef}
                    style={StyleSheet.absoluteFill}
                    initialRegion={DEFAULT_REGION}
                    // Only enable once granted: on iOS, showsUserLocation prompts for permission itself
                    showsUserLocation={isLocationGranted(permission)}
                    showsMyLocationButton={false}
                    onUserLocationChange={handleUserLocationChange}
                    animatedProps={animatedMapProps}
                    pointsOfInterestFilter={POINTS_OF_INTEREST}
                    customMapStyle={GOOGLE_MAP_STYLE}
                >
                    {props.locations?.map((location) => (
                        <SpotMarker
                            key={location.location_id}
                            location={location}
                            onPress={props.onLocationPress}
                        />
                    ))}
                </AnimatedMapView>
                {/* Bottom right, so it doesn't cover the map provider's own logo and legal link.
                    Rises with the sheet via `attributionPosition`. */}
                <OsmAttribution corner="bottomRight" style={attributionPosition} />
            </View>
        </View>
    );
}

/**
 * Spot locations come from OpenStreetMap, whose license (ODbL) requires this credit on any
 * map that shows them. Place it inside the map's container, in a corner the map's own
 * logo doesn't use.
 */
export function OsmAttribution({
    corner,
    style,
}: {
    corner: 'topRight' | 'bottomRight';
    /** Extra positioning, e.g. an animated `bottom` that follows a sheet */
    style?: ComponentProps<typeof Animated.View>['style'];
}) {
    return (
        <Animated.View
            style={[styles.attribution, corner === 'topRight' ? styles.attributionTop : styles.attributionBottom, style]}
            pointerEvents="none"
        >
            <Text variant="caption" color="textSecondary">© OpenStreetMap contributors</Text>
        </Animated.View>
    );
}

const styles = StyleSheet.create({
    container: {
        borderRadius: BORDER_RADIUS,
        // Android only draws elevation shadows on views with a background
        backgroundColor: colors.surface,
    },
    square: { borderRadius: 0 },
    clip: {
        flex: 1,
        borderRadius: BORDER_RADIUS,
        overflow: 'hidden',
    },
    attribution: {
        position: 'absolute',
        right: 0,
        paddingHorizontal: 6,
        paddingVertical: 2,
        backgroundColor: colors.surface,
        opacity: 0.85,
    },
    attributionBottom: {
        bottom: 0,
        borderTopLeftRadius: 8,
    },
    attributionTop: {
        top: 0,
        borderBottomLeftRadius: 8,
    },
});
