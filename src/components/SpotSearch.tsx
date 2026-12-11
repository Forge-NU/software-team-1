
import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
    ActivityIndicator,
    Pressable,
    Text,
    View,
} from 'react-native'
import {
    Feather,
    MaterialCommunityIcons,
} from '@expo/vector-icons'

import Badge from './Badge'
import {
    getSearchOrigin,
    type SearchOrigin,
    type SpotSummary,
} from '../lib/checkIn'
import { SEARCH_PAGE_SIZE, searchLocations } from '../lib/spotSearch'
import { NU_CAMPUS } from '../lib/exploreSource'
import {
    createStyles,
    radius,
    spacing,
    typography,
    useColors,
} from '../theme'

// Turn the latest report time into readable text.
function reportedAgo(iso: string): string {
    const timestamp = Date.parse(iso)

    if (!Number.isFinite(timestamp)) {
        return 'No recent updates'
    }

    const minutes = Math.max(
        0,
        Math.floor((Date.now() - timestamp) / 60_000)
    )

    if (minutes < 1) return 'Reported just now'

    if (minutes < 60) {
        return `Reported ${minutes} min ago`
    }

    const hours = Math.floor(minutes / 60)

    if (hours < 24) {
        return `Reported ${hours} hr ago`
    }

    const days = Math.floor(hours / 24)

    return `Reported ${days} day${days === 1 ? '' : 's'} ago`
}

/** `enabled` delays the location lookup, which can ask for permission */
export function useSpotSearch(query: string, enabled = true) {
    const [results, setResults] = useState<SpotSummary[]>([])
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [retryCount, setRetryCount] = useState(0)

    // Later pages, loaded by loadMore. Refs let loadMore skip duplicate calls without re-creating it
    const [hasMore, setHasMore] = useState(false)
    const [loadingMore, setLoadingMore] = useState(false)
    const [loadMoreError, setLoadMoreError] = useState<string | null>(null)
    const searchId = useRef(0)
    const page = useRef(0)
    const hasMoreRef = useRef(false)
    const loadingMoreRef = useRef(false)

    // Use campus coordinates only when location is unavailable.
    // Walking time is hidden when we're using this fallback.
    const [origin, setOrigin] = useState<SearchOrigin>({
        ...NU_CAMPUS,
        isFallback: true,
    })

    useEffect(() => {
        if (!enabled) return
        let active = true

        getSearchOrigin()
            .then((position) => {
                if (active) {
                    setOrigin(position)
                }
            })
            .catch((err) => {
                console.warn('Location unavailable:', err)
            })

        return () => {
            active = false
        }
    }, [enabled])

    // Debounce search so we don't search on every keystroke.
    useEffect(() => {
        const text = query.trim()
        let cancelled = false

        // A new search drops any later pages and ignores a load-more still in flight
        searchId.current++
        page.current = 0
        hasMoreRef.current = false
        loadingMoreRef.current = false
        setHasMore(false)
        setLoadingMore(false)
        setLoadMoreError(null)

        if (!text) {
            setResults([])
            setLoading(false)
            setError(null)
            return
        }

        setLoading(true)
        setError(null)
        setResults([])

        const timer = setTimeout(async () => {
            try {
                const spots = await searchLocations(text, origin)

                if (!cancelled) {
                    setResults(spots)
                    setError(null)
                    hasMoreRef.current = spots.length === SEARCH_PAGE_SIZE
                    setHasMore(hasMoreRef.current)
                }
            } catch (err) {
                console.error('Spot search failed:', err)

                if (!cancelled) {
                    setResults([])
                    setError(
                        "Couldn't load spots. Check your connection and try again."
                    )
                }
            } finally {
                if (!cancelled) {
                    setLoading(false)
                }
            }
        }, 300)

        // Ignore results from an outdated search.
        return () => {
            cancelled = true
            clearTimeout(timer)
        }
    }, [query, origin, retryCount])

    const loadMore = useCallback(async () => {
        const text = query.trim()
        if (!text || !hasMoreRef.current || loadingMoreRef.current) return

        const id = searchId.current
        const next = page.current + 1
        loadingMoreRef.current = true
        setLoadingMore(true)
        setLoadMoreError(null)

        try {
            const spots = await searchLocations(text, origin, next)
            if (id !== searchId.current) return
            page.current = next
            // Skip any spot already shown, in case a location was added between pages
            setResults((prev) => {
                const shown = new Set(prev.map((spot) => spot.locationId))
                return [...prev, ...spots.filter((spot) => !shown.has(spot.locationId))]
            })
            hasMoreRef.current = spots.length === SEARCH_PAGE_SIZE
            setHasMore(hasMoreRef.current)
        } catch (err) {
            console.error('Loading more search results failed:', err)
            if (id === searchId.current) setLoadMoreError("Couldn't load more spots.")
        } finally {
            if (id === searchId.current) {
                loadingMoreRef.current = false
                setLoadingMore(false)
            }
        }
    }, [query, origin])

    return {
        results,
        loading,
        error,
        retry: () => setRetryCount((value) => value + 1),
        hasMore,
        loadingMore,
        loadMoreError,
        loadMore,
    }
}

export function SpotSearchResult({
    spot,
    onPress,
}: {
    spot: SpotSummary
    onPress: (spot: SpotSummary) => void
}) {
    const styles = useStyles()
    const colors = useColors()
    return (
        <Pressable
            style={({ pressed }) => [
                styles.card,
                pressed && styles.cardPressed,
            ]}
            onPress={() => onPress(spot)}
            accessibilityRole="button"
            accessibilityLabel={`Select ${spot.name}`}
        >
            {/* Spot name and crowding status */}
            <View style={styles.cardHeader}>
                <Text style={styles.spotName}>
                    {spot.name}
                </Text>

                {!!spot.status && (
                    <Badge
                        label={spot.status}
                        tone={spot.statusTone}
                    />
                )}
            </View>

            {/* Freshness */}
            <View style={styles.reportRow}>
                <Feather
                    name="clock"
                    size={15}
                    color={colors.textSecondary}
                />

                <Text style={styles.reportText}>
                    {spot.reportedAt
                        ? reportedAgo(spot.reportedAt)
                        : 'No recent updates'}
                </Text>
            </View>

            {/* Noise, outlets, and walking time */}
            <View style={styles.amenitiesRow}>
                {!!spot.noiseLabel && (
                    <View style={styles.amenity}>
                        <Feather
                            name="volume-2"
                            size={15}
                            color={colors.textSecondary}
                        />

                        <Text style={styles.amenityText}>
                            {spot.noiseLabel}
                        </Text>
                    </View>
                )}

                {!!spot.outlets && (
                    <View style={styles.amenity}>
                        <MaterialCommunityIcons
                            name="power-plug-outline"
                            size={16}
                            color={colors.textSecondary}
                        />

                        <Text style={styles.amenityText}>
                            Outlets
                        </Text>
                    </View>
                )}

                {spot.walkMinutes != null && (
                    <View style={styles.amenity}>
                        <Feather
                            name="map-pin"
                            size={15}
                            color={colors.textSecondary}
                        />

                        <Text style={styles.amenityText}>
                            {spot.walkMinutes} min walk
                        </Text>
                    </View>
                )}
            </View>
        </Pressable>
    )
}

/** Loading, error and no-results states; renders nothing when there are results */
export function SpotSearchStatus({
    query,
    loading,
    error,
    onRetry,
    hasResults = false,
}: {
    query: string
    loading: boolean
    error: string | null
    onRetry: () => void
    hasResults?: boolean
}) {
    const styles = useStyles()
    const colors = useColors()

    if (loading) {
        return (
            <View style={styles.emptyState}>
                <ActivityIndicator
                    size="large"
                    color={colors.primaryDark}
                />

                <Text style={styles.emptyDescription}>
                    Searching spots...
                </Text>
            </View>
        )
    }

    if (error) {
        return (
            <View style={styles.emptyState}>
                <Feather
                    name="wifi-off"
                    size={30}
                    color={colors.textSecondary}
                />

                <Text style={styles.emptyTitle}>
                    Search unavailable
                </Text>

                <Text style={styles.emptyDescription}>
                    {error}
                </Text>

                <Pressable
                    style={styles.retryButton}
                    onPress={onRetry}
                    accessibilityRole="button"
                    accessibilityLabel="Try searching again"
                >
                    <Text style={styles.retryText}>
                        Try again
                    </Text>
                </Pressable>
            </View>
        )
    }

    if (hasResults) return null

    return (
        <View style={styles.emptyState}>
            <Feather
                name="search"
                size={30}
                color={colors.textSecondary}
            />

            <Text style={styles.emptyTitle}>
                No spots found
            </Text>

            <Text style={styles.emptyDescription}>
                No spots match "{query}". Try another spot or
                building name.
            </Text>
        </View>
    )
}

/** Below the results: a spinner while the next page loads, or a retry if it failed */
export function SpotSearchFooter({
    loadingMore,
    error,
    onRetry,
}: {
    loadingMore: boolean
    error: string | null
    onRetry: () => void
}) {
    const styles = useStyles()
    const colors = useColors()

    if (loadingMore) {
        return (
            <View style={styles.footer}>
                <ActivityIndicator color={colors.primaryDark} />
            </View>
        )
    }

    if (!error) return null

    return (
        <View style={styles.footer}>
            <Text style={styles.emptyDescription}>{error}</Text>
            <Pressable
                style={styles.retryButton}
                onPress={onRetry}
                accessibilityRole="button"
                accessibilityLabel="Try loading more spots again"
            >
                <Text style={styles.retryText}>Try again</Text>
            </Pressable>
        </View>
    )
}

// F-11 UI styles based on the Search Figma.
const useStyles = createStyles((colors) => ({
    // Spot cards
    card: {
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: radius.xl,
        paddingHorizontal: spacing.md,
        paddingVertical: spacing.md,
        gap: spacing.xs,

        // Subtle shadow like the Figma cards
        shadowColor: colors.shadow,
        shadowOffset: {
            width: 0,
            height: 2,
        },
        shadowOpacity: 0.04,
        shadowRadius: 5,
        elevation: 1,
    },

    cardPressed: {
        opacity: 0.75,
        backgroundColor: colors.background,
    },

    cardHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: spacing.sm,
    },

    spotName: {
        ...typography.bodyStrong,
        color: colors.textPrimary,
        flex: 1,
        flexShrink: 1,
    },

    // Report time
    reportRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.xs,
    },

    reportText: {
        ...typography.caption,
        color: colors.textSecondary,
    },

    // Noise, outlets, and walking time
    amenitiesRow: {
        flexDirection: 'row',
        alignItems: 'center',
        flexWrap: 'wrap',
        columnGap: spacing.md,
        rowGap: spacing.xs,
    },

    amenity: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.xxs,
    },

    amenityText: {
        ...typography.caption,
        color: colors.textSecondary,
    },

    // Empty and error states
    emptyState: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: spacing.lg,
        paddingVertical: 56,
        gap: spacing.sm,
    },

    emptyTitle: {
        ...typography.heading,
        color: colors.textPrimary,
        textAlign: 'center',
    },

    emptyDescription: {
        ...typography.bodySmall,
        color: colors.textSecondary,
        textAlign: 'center',
    },

    retryButton: {
        backgroundColor: colors.primaryLight,
        paddingHorizontal: spacing.lg,
        paddingVertical: spacing.sm,
        borderRadius: radius.pill,
        marginTop: spacing.sm,
    },

    retryText: {
        ...typography.bodyStrong,
        color: colors.primaryDark,
    },

    footer: {
        alignItems: 'center',
        paddingVertical: spacing.lg,
        gap: spacing.xs,
    },
}))
