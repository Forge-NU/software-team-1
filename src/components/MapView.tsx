import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Platform, Pressable, StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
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
import { createStyles, useColors } from '@/theme';
import type { Location } from '@/types/location';
import { NU_CAMPUS } from '@/lib/exploreSource';
import { distanceMeters } from '@/lib/exploreRanking';
import type { ExploreArea } from '@/hooks/useExploreSpots';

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

const RECENTER_SIZE = 44;
/** Gap from the bottom of the map area to the recenter button, enough to clear the OSM credit */
const RECENTER_ABOVE_CREDIT = 32;

/** "Search this area" shows once the map center is this share of the loaded radius away, or the view is this many times wider */
const AREA_MOVE_SHARE = 0.25;
const AREA_ZOOM_OUT_FACTOR = 2;
/** Bounds for the radius searched, so zooming far in or out still makes a sensible request */
const MIN_AREA_RADIUS_METERS = 500;
const MAX_AREA_RADIUS_METERS = 5000;
/** Lines the pill's middle up with the recenter button's */
const SEARCH_AREA_HEIGHT = 36;

/** The area the map shows, as a center and the radius that covers its shorter side */
function regionToArea(region: Region): ExploreArea {
    const heightMeters = region.latitudeDelta * METERS_PER_DEGREE;
    const widthMeters = region.longitudeDelta * METERS_PER_DEGREE * Math.cos((region.latitude * Math.PI) / 180);
    const radius = Math.min(heightMeters, widthMeters) / 2;
    return {
        latitude: region.latitude,
        longitude: region.longitude,
        radiusMeters: Math.round(Math.min(MAX_AREA_RADIUS_METERS, Math.max(MIN_AREA_RADIUS_METERS, radius))),
    };
}

/** True when `view` is far enough from what's loaded that searching it would show different spots */
function differsFromLoaded(view: ExploreArea, loaded: ExploreArea): boolean {
    const moved = distanceMeters(view.latitude, view.longitude, loaded.latitude, loaded.longitude);
    return moved > loaded.radiusMeters * AREA_MOVE_SHARE || view.radiusMeters > loaded.radiusMeters * AREA_ZOOM_OUT_FACTOR;
}

type UserCoordinate = NonNullable<UserLocationChangeEvent['nativeEvent']['coordinate']>;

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
    /** The area the shown spots were loaded for. With onSearchArea, moving away from it offers "Search this area" */
    loadedArea?: ExploreArea;
    onSearchArea?: (area: ExploreArea) => void;
    /** Hides "Search this area", e.g. while a text search is open */
    searchAreaHidden?: boolean;
    /** Called when the recenter button is pressed */
    onRecenter?: () => void;
}

export default function MapViewComponent<T extends MapSpot>(props: MapViewComponentProps<T>) {
    const styles = useStyles();
    const colors = useColors();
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
    const recenterPosition = useAnimatedStyle(() => ({ bottom: bottom.value + RECENTER_ABOVE_CREDIT }));
    const searchAreaPosition = useAnimatedStyle(() => ({
        bottom: bottom.value + RECENTER_ABOVE_CREDIT + (RECENTER_SIZE - SEARCH_AREA_HEIGHT) / 2,
    }));
    const mapRef = useRef<MapView>(null);
    const { permission } = useLocationPermission();
    // Only center on the user automatically once, so the map doesn't jump back while they're panning
    const hasCentered = useRef(false);
    // A ref, so location updates while walking don't re-render every marker
    const userCoordinate = useRef<UserCoordinate | null>(null);
    const [hasUserLocation, setHasUserLocation] = useState(false);
    // Whether the map is still on the user; dragging it away turns this off until they recenter
    const [isCentered, setIsCentered] = useState(false);

    // Set while our own animation runs, so its region change isn't taken for the user's
    const animatingTo = useRef(false);

    const centerOn = (coordinate: UserCoordinate) => {
        // Approximate locations can be several km off, so zoom out enough to cover that area
        const delta = permission === 'approximate'
            ? Math.max(APPROXIMATE_DELTA, (coordinate.accuracy / METERS_PER_DEGREE) * 2.5)
            : PRECISE_DELTA;

        animatingTo.current = true;
        mapRef.current?.animateToRegion({
            latitude: coordinate.latitude,
            longitude: coordinate.longitude,
            latitudeDelta: delta,
            longitudeDelta: delta,
        }, 400);
        setIsCentered(true);
    };

    const handleUserLocationChange = (event: UserLocationChangeEvent) => {
        const coordinate = event.nativeEvent.coordinate;
        if (!coordinate) return;
        userCoordinate.current = coordinate;
        setHasUserLocation(true);
        if (hasCentered.current) return;
        hasCentered.current = true;
        centerOn(coordinate);
    };

    const showRecenter = isLocationGranted(permission) && hasUserLocation;

    // Only offer "Search this area" after the user moves the map, not after our own centering animations.
    // Drags come from onPanDrag; pinches have no event on Apple Maps, so a zoom we didn't animate counts too
    const touchedMap = useRef(false);
    const lastDelta = useRef<number | null>(null);
    const [viewArea, setViewArea] = useState<ExploreArea | null>(null);
    const { loadedArea, onSearchArea } = props;
    const showSearchArea =
        !!onSearchArea && !!loadedArea && !!viewArea && !props.searchAreaHidden && differsFromLoaded(viewArea, loadedArea);

    const handleRegionChangeComplete = (region: Region) => {
        const zoomed = lastDelta.current != null && Math.abs(region.latitudeDelta / lastDelta.current - 1) > 0.1;
        lastDelta.current = region.latitudeDelta;
        if (animatingTo.current) {
            animatingTo.current = false;
            return;
        }
        if (zoomed) touchedMap.current = true;
        if (!touchedMap.current) return;
        setViewArea(regionToArea(region));
    };

    const searchArea = () => {
        if (!viewArea) return;
        onSearchArea?.(viewArea);
        touchedMap.current = false;
        setViewArea(null);
    };

    const recenter = () => {
        if (userCoordinate.current) centerOn(userCoordinate.current);
        touchedMap.current = false;
        setViewArea(null);
        props.onRecenter?.();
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
                    onPanDrag={() => {
                        touchedMap.current = true;
                        setIsCentered(false);
                    }}
                    onRegionChangeComplete={handleRegionChangeComplete}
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
                {showSearchArea && (
                    <Animated.View style={[styles.searchAreaRow, searchAreaPosition]} pointerEvents="box-none">
                        <Pressable
                            onPress={searchArea}
                            accessibilityRole="button"
                            hitSlop={8}
                            style={styles.searchAreaButton}
                        >
                            <Ionicons name="search" size={14} color={colors.primaryDark} />
                            <Text variant="label" color="primaryDark">Search here</Text>
                        </Pressable>
                    </Animated.View>
                )}
                {showRecenter && (
                    <Animated.View style={[styles.recenter, recenterPosition]}>
                        <Pressable
                            onPress={recenter}
                            accessibilityRole="button"
                            accessibilityLabel="Center map on your location"
                            accessibilityState={{ selected: isCentered }}
                            hitSlop={8}
                            style={styles.recenterButton}
                        >
                            <Ionicons
                                name={isCentered ? 'navigate' : 'navigate-outline'}
                                size={20}
                                color={isCentered ? colors.primaryDark : colors.textSecondary}
                            />
                        </Pressable>
                    </Animated.View>
                )}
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
    const styles = useStyles();
    return (
        <Animated.View
            style={[styles.attribution, corner === 'topRight' ? styles.attributionTop : styles.attributionBottom, style]}
            pointerEvents="none"
        >
            <Text variant="caption" color="textSecondary">© OpenStreetMap contributors</Text>
        </Animated.View>
    );
}

const useStyles = createStyles((colors) => ({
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
    searchAreaRow: {
        position: 'absolute',
        left: 0,
        right: 0,
        alignItems: 'center',
    },
    searchAreaButton: {
        height: SEARCH_AREA_HEIGHT,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 14,
        borderRadius: SEARCH_AREA_HEIGHT / 2,
        backgroundColor: colors.surface,
        shadowColor: colors.shadow,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.15,
        shadowRadius: 4,
        elevation: 3,
    },
    recenter: {
        position: 'absolute',
        right: 12,
    },
    recenterButton: {
        width: RECENTER_SIZE,
        height: RECENTER_SIZE,
        borderRadius: RECENTER_SIZE / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.surface,
        shadowColor: colors.shadow,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.15,
        shadowRadius: 4,
        elevation: 3,
    },
}));
