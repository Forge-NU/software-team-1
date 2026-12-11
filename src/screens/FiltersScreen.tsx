
import React, { useEffect, useState } from 'react';
import {
    ScrollView,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Slider from '@react-native-community/slider';
import { MaterialCommunityIcons } from '@expo/vector-icons';

import { EXPLORE_RADIUS_METERS } from '../constants/explore';
import { formatMiles } from '../lib/distance';

import {
    createStyles,
    useColors,
    spacing,
    radius,
    typography,
} from '../theme';

// All selections from the Filters screen
export type Filters = {
    atmosphere: string | null;
    locationTypes: string[];
    amenities: string[];
    priceRangeIds: number[];

    // Future exact-dollar price option
    minPrice: number | null;
    maxPrice: number | null;

    accessible: boolean;

    // Search radius in miles; null uses the default Explore radius
    maxDistanceMiles: number | null;
};

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

// Nothing selected by default
export const emptyFilters: Filters = {
    atmosphere: null,
    locationTypes: [],
    amenities: [],
    priceRangeIds: [],
    minPrice: null,
    maxPrice: null,
    accessible: false,
    maxDistanceMiles: null,
};

const MIN_MILES = 0.25;
const MAX_MILES = 5;
const MILES_STEP = 0.25;
const DEFAULT_MILES = EXPLORE_RADIUS_METERS / 1609.344;

type FiltersScreenProps = {
    initialFilters?: Filters;

    // Called immediately whenever filters change
    onFiltersChange?: (filters: Filters) => void;

    // Called when Show spots is pressed
    onApply?: (filters: Filters) => void;
};

type IconOption = { label: string; icon: IconName };

const noiseOptions: IconOption[] = [
    { label: 'Quiet', icon: 'volume-low' },
    { label: 'Moderate', icon: 'volume-medium' },
    { label: 'Loud', icon: 'volume-high' },
];

const locationOptions: IconOption[] = [
    { label: 'Campus', icon: 'school-outline' },
    { label: 'Library', icon: 'book-open-page-variant-outline' },
    { label: 'Café', icon: 'coffee-outline' },
    { label: 'Public Space', icon: 'tree-outline' },
];

const amenityOptions: IconOption[] = [
    { label: 'Outlets', icon: 'power-plug-outline' },
    { label: 'Wi-Fi', icon: 'wifi' },
    { label: 'Food & Drinks', icon: 'food-fork-drink' },
    { label: 'Study Rooms', icon: 'door-closed' },
];

const priceOptions = [
    { id: 0, label: 'Free' },
    { id: 1, label: '$' },
    { id: 2, label: '$$' },
    { id: 3, label: '$$$' },
    { id: 4, label: '$$$$' },
];

export default function FiltersScreen({
    initialFilters = emptyFilters,
    onFiltersChange,
    onApply,
}: FiltersScreenProps) {
    const styles = useStyles();
    const colors = useColors();
    // The footer clears the home indicator; the native header covers the top
    const { bottom } = useSafeAreaInsets();

    // Stores the currently selected options
    const [filters, setFilters] = useState<Filters>(() => ({
        ...emptyFilters,
        ...initialFilters,
        locationTypes: [...(initialFilters.locationTypes ?? [])],
        amenities: [...(initialFilters.amenities ?? [])],
        priceRangeIds: [...(initialFilters.priceRangeIds ?? [])],
    }));

    // NEW: Apply selections immediately to the parent.
    // No need to press Show Results to save filters.
    useEffect(() => {
        onFiltersChange?.(filters);
    }, [filters, onFiltersChange]);

    // Selecting the same noise option again deselects it
    const selectNoise = (value: string) => {
        setFilters((previous) => ({
            ...previous,
            atmosphere:
                previous.atmosphere === value
                    ? null
                    : value,
        }));
    };

    // Toggle location or amenity selection
    const toggleMulti = (
        category: 'locationTypes' | 'amenities',
        value: string
    ) => {
        setFilters((previous) => ({
            ...previous,
            [category]: previous[category].includes(value)
                ? previous[category].filter(
                    (item: string) => item !== value
                )
                : [...previous[category], value],
        }));
    };

    // Toggle price categories
    const togglePrice = (id: number) => {
        setFilters((previous) => ({
            ...previous,
            priceRangeIds: previous.priceRangeIds.includes(id)
                ? previous.priceRangeIds.filter(
                    (item: number) => item !== id
                )
                : [...previous.priceRangeIds, id],
        }));
    };

    // Toggle accessibility
    const toggleAccessibility = () => {
        setFilters((previous) => ({
            ...previous,
            accessible: !previous.accessible,
        }));
    };

    // Nothing is applied until Show spots
    const resetFilters = () => {
        setFilters({
            ...emptyFilters,
            locationTypes: [],
            amenities: [],
            priceRangeIds: [],
        });
        setDraggingMiles(null);
    };

    // The slider moves freely while dragging; filters (and the refetch) update on release
    const [draggingMiles, setDraggingMiles] = useState<number | null>(null);
    const shownMiles = draggingMiles ?? filters.maxDistanceMiles ?? DEFAULT_MILES;

    // Counts every selected option, including Any noise level
    const activeCount =
        (filters.atmosphere !== null ? 1 : 0) +
        filters.locationTypes.length +
        filters.amenities.length +
        filters.priceRangeIds.length +
        (filters.accessible ? 1 : 0) +
        (filters.maxDistanceMiles !== null ? 1 : 0);

    // Render a selectable filter card
    const renderOption = (
        label: string,
        selected: boolean,
        onPress: () => void,
        isRadio = false,
        fullWidth = false,
        icon?: IconName
    ) => (
        <TouchableOpacity
            key={label}
            style={[
                styles.option,
                fullWidth && styles.fullWidth,
                selected && styles.selectedOption,
            ]}
            onPress={onPress}
            accessibilityRole={
                isRadio ? 'radio' : 'checkbox'
            }
            accessibilityState={{ checked: selected }}
        >
            {icon ? (
                <MaterialCommunityIcons
                    name={icon}
                    size={22}
                    color={selected ? colors.primaryDark : colors.textSecondary}
                />
            ) : (
                <View
                    style={[
                        isRadio ? styles.radio : styles.checkbox,
                        selected && styles.selectedIndicator,
                    ]}
                >
                    {selected && (
                        <Text style={styles.checkMark}>
                            {isRadio ? '●' : '✓'}
                        </Text>
                    )}
                </View>
            )}

            <Text
                style={[
                    styles.optionText,
                    selected && styles.selectedText,
                ]}
            >
                {label}
            </Text>
        </TouchableOpacity>
    );

    return (
        <View style={styles.container}>
            {/* Main filter options */}
            <ScrollView
                style={styles.scrollView}
                contentContainerStyle={styles.content}
                keyboardShouldPersistTaps="handled"
                // Starts below the glass header (iOS 26) but scrolls up under it
                contentInsetAdjustmentBehavior="automatic"
            >
                {/* Noise level */}
                <Text style={styles.sectionTitle}>
                    Noise level
                </Text>

                <View style={styles.optionContainer}>
                    {noiseOptions.map((option) =>
                        renderOption(
                            option.label,
                            filters.atmosphere === option.label,
                            () => selectNoise(option.label),
                            true,
                            false,
                            option.icon
                        )
                    )}
                </View>

                {/* Location type */}
                <Text style={styles.sectionTitle}>
                    Location type
                </Text>

                <View style={styles.optionContainer}>
                    {locationOptions.map((option) =>
                        renderOption(
                            option.label,
                            filters.locationTypes.includes(option.label),
                            () => toggleMulti('locationTypes', option.label),
                            false,
                            false,
                            option.icon
                        )
                    )}
                </View>

                {/* Amenities */}
                <Text style={styles.sectionTitle}>
                    Amenities
                </Text>

                <View style={styles.optionContainer}>
                    {amenityOptions.map((option) =>
                        renderOption(
                            option.label,
                            filters.amenities.includes(option.label),
                            () => toggleMulti('amenities', option.label),
                            false,
                            false,
                            option.icon
                        )
                    )}
                </View>

                {/* Distance */}
                <View style={styles.sectionHeader}>
                    <Text style={[styles.sectionTitle, styles.sectionTitleInline]}>
                        Distance
                    </Text>
                    <View style={styles.distanceValue}>
                        <MaterialCommunityIcons
                            name="map-marker-distance"
                            size={18}
                            color={colors.primaryDark}
                        />
                        <Text style={styles.distanceText}>
                            {formatMiles(shownMiles)}
                        </Text>
                    </View>
                </View>

                <View style={styles.sliderCard}>
                    <Slider
                        minimumValue={MIN_MILES}
                        maximumValue={MAX_MILES}
                        step={MILES_STEP}
                        value={shownMiles}
                        onValueChange={setDraggingMiles}
                        onSlidingComplete={(value) => {
                            setDraggingMiles(null);
                            setFilters((previous) => ({
                                ...previous,
                                maxDistanceMiles: value,
                            }));
                        }}
                        minimumTrackTintColor={colors.primary}
                        maximumTrackTintColor={colors.border}
                        thumbTintColor={colors.primary}
                        accessibilityLabel="Maximum distance in miles"
                        accessibilityValue={{ text: formatMiles(shownMiles) }}
                    />
                    <View style={styles.sliderLabels}>
                        <Text style={styles.sliderLabel}>{formatMiles(MIN_MILES)}</Text>
                        <Text style={styles.sliderLabel}>{formatMiles(MAX_MILES)}</Text>
                    </View>
                </View>

                {/* Price range */}
                <Text style={styles.sectionTitle}>
                    Price range
                </Text>

                <View style={styles.optionContainer}>
                    {priceOptions.map((option) =>
                        renderOption(
                            option.label,
                            filters.priceRangeIds.includes(option.id),
                            () => togglePrice(option.id)
                        )
                    )}
                </View>

                {/* Accessibility */}
                <Text style={styles.sectionTitle}>
                    Accessibility
                </Text>

                <View style={styles.optionContainer}>
                    {renderOption(
                        'Accessible',
                        filters.accessible,
                        toggleAccessibility
                    )}
                </View>
            </ScrollView>

            <View style={[styles.footer, { paddingBottom: bottom }]}>
                <View style={styles.actions}>
                    <TouchableOpacity
                        style={[
                            styles.resetButton,
                            activeCount === 0 && styles.disabled,
                        ]}
                        onPress={resetFilters}
                        disabled={activeCount === 0}
                        accessibilityRole="button"
                        accessibilityState={{ disabled: activeCount === 0 }}
                    >
                        <Text style={styles.resetText}>Reset</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                        style={styles.showButton}
                        onPress={() => onApply?.(filters)}
                        accessibilityRole="button"
                    >
                        <Text style={styles.showButtonText}>
                            Show spots
                        </Text>
                    </TouchableOpacity>
                </View>
            </View>
        </View>
    );
}

const useStyles = createStyles((colors) => ({
    container: {
        flex: 1,
        backgroundColor: colors.background,
    },

    scrollView: {
        flex: 1,
    },

    content: {
        paddingHorizontal: spacing.xl,
    },

    sectionTitle: {
        ...typography.heading,
        color: colors.textPrimary,
        marginBottom: spacing.sm,
    },

    sectionHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: spacing.sm,
    },

    sectionTitleInline: {
        marginBottom: 0,
    },

    distanceValue: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.xs,
    },

    distanceText: {
        ...typography.bodyStrong,
        color: colors.primaryDark,
    },

    sliderCard: {
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: radius.lg,
        paddingHorizontal: spacing.md,
        paddingVertical: spacing.sm,
        marginBottom: spacing.xl,
    },

    sliderLabels: {
        flexDirection: 'row',
        justifyContent: 'space-between',
    },

    sliderLabel: {
        ...typography.body,
        color: colors.textSecondary,
    },

    optionContainer: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: spacing.sm,
        marginBottom: spacing.xl,
    },

    option: {
        flexBasis: '46%',
        flexGrow: 1,
        minHeight: 60,
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.sm,
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: radius.lg,
        paddingHorizontal: spacing.sm,
        paddingVertical: spacing.sm,
    },

    fullWidth: {
        flexBasis: '100%',
    },

    selectedOption: {
        backgroundColor: colors.primaryLight,
        borderColor: colors.primary,
    },

    optionText: {
        ...typography.body,
        color: colors.textPrimary,
        flexShrink: 1,
    },

    selectedText: {
        fontFamily: typography.bodyStrong.fontFamily,
    },

    radio: {
        width: 22,
        height: 22,
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
        alignItems: 'center',
        justifyContent: 'center',
    },

    checkbox: {
        width: 22,
        height: 22,
        borderRadius: radius.sm,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
        alignItems: 'center',
        justifyContent: 'center',
    },

    selectedIndicator: {
        borderColor: colors.primaryDark,
    },

    checkMark: {
        color: colors.primaryDark,
        fontSize: 13,
        fontWeight: '700',
    },

    footer: {
        paddingHorizontal: spacing.xl,
        paddingTop: spacing.sm,
        paddingBottom: spacing.sm,
        backgroundColor: colors.background,
        borderTopWidth: 1,
        borderColor: colors.border,
    },

    actions: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.sm,
    },

    resetButton: {
        paddingVertical: spacing.md,
        paddingHorizontal: spacing.lg,
        borderRadius: radius.lg,
        alignItems: 'center',
    },

    resetText: {
        ...typography.bodyStrong,
        color: colors.primaryDark,
    },

    disabled: {
        opacity: 0.4,
    },

    showButton: {
        flex: 1,
        backgroundColor: colors.primary,
        padding: spacing.md,
        borderRadius: radius.lg,
        alignItems: 'center',
    },

    showButtonText: {
        ...typography.bodyStrong,
        color: colors.textPrimary,
    },
}));
