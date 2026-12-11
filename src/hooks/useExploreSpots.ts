import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';

import { DEFAULT_EXPLORE_ORIGIN, EXPLORE_RADIUS_METERS } from '@/constants/explore';
import { MAX_RANKED_SPOTS, type ExploreFilters, type ExploreSpot, type RankPreferences } from '@/lib/exploreRanking';
import { getExploreSpots } from '@/lib/exploreSource';

// Coming back to Explore only reloads if the spots are older than this, so quick tab switches don't
const AUTO_REFRESH_AFTER_MS = 60_000;
/** Cards shown at first and added each time the list nears its end */
export const EXPLORE_PAGE_SIZE = 20;

/** A map area picked with "Search this area" */
export interface ExploreArea {
  latitude: number;
  longitude: number;
  radiusMeters: number;
}

export interface UseExploreSpotsOptions {
  filters?: ExploreFilters;
  sort?: 'best' | 'distance';
  latitude?: number;
  longitude?: number;
  /** The user's study preferences; personalizes 'best' ranking (B-25). */
  preferences?: RankPreferences | null;
  /** Search here instead of around latitude/longitude, which stay the origin for card distances */
  area?: ExploreArea | null;
  /** Search radius around the user, from the Distance filter. Defaults to EXPLORE_RADIUS_METERS */
  radiusMeters?: number;
}

/**
 * The spots Explore shows. Call this once in the Explore screen and pass `spots` to both
 * the list (F-3) and the map (F-2), so the two always show the same spots.
 *
 * Every spot in range is loaded and ranked up front, then `spots` grows a page at a time with
 * `showMore`, so later pages never outrank earlier ones.
 */
export function useExploreSpots({
  filters,
  sort = 'distance',
  latitude = DEFAULT_EXPLORE_ORIGIN.latitude,
  longitude = DEFAULT_EXPLORE_ORIGIN.longitude,
  preferences = null,
  area = null,
  radiusMeters = EXPLORE_RADIUS_METERS,
}: UseExploreSpotsOptions = {}) {
  const [allSpots, setAllSpots] = useState<ExploreSpot[]>([]);
  const [shownCount, setShownCount] = useState(EXPLORE_PAGE_SIZE);
  // Bumped whenever the list starts over at its first page, so the screen can scroll back to the top
  const [listVersion, setListVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // When the current spots were fetched, for the "Updated X min ago" refresh button
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const requestId = useRef(0);
  // Refs too, so the focus and app-state listeners read the latest values without re-subscribing
  const updatedAtRef = useRef<number | null>(null);
  const loadingRef = useRef(true);
  // Compare by value, so a new filters object with the same contents doesn't refetch
  const filtersKey = JSON.stringify(filters ?? {});
  // Only the fields ranking uses, so e.g. toggling notifications doesn't refetch
  const preferencesKey = JSON.stringify(
    preferences
      ? { preferredNoise: preferences.preferredNoise, preferredAmenities: preferences.preferredAmenities }
      : null,
  );

  // Primitives, so a new area object with the same values doesn't refetch
  const areaLatitude = area?.latitude;
  const areaLongitude = area?.longitude;
  const areaRadius = area?.radiusMeters;

  const load = useCallback(async () => {
    // Only the newest request may update state, in case filters change mid-fetch
    const id = ++requestId.current;
    setLoading(true);
    loadingRef.current = true;
    try {
      const inArea = areaLatitude != null && areaLongitude != null && areaRadius != null;
      const params = {
        latitude: inArea ? areaLatitude : latitude,
        longitude: inArea ? areaLongitude : longitude,
        radiusMeters: inArea ? areaRadius : radiusMeters,
        origin: inArea ? { latitude, longitude } : null,
        filters: JSON.parse(filtersKey) as ExploreFilters,
        sort,
        preferences: JSON.parse(preferencesKey) as RankPreferences | null,
        limit: MAX_RANKED_SPOTS,
      };
      // Mock or live data, switched in one place by USE_MOCK_DATA in exploreSource
      const result = await getExploreSpots(params);
      if (id !== requestId.current) return;
      setAllSpots(result);
      updatedAtRef.current = Date.now();
      setUpdatedAt(updatedAtRef.current);
      setError(null);
    } catch {
      if (id !== requestId.current) return;
      setError("Couldn't load spots. Check your connection and try again.");
    } finally {
      if (id === requestId.current) {
        setLoading(false);
        loadingRef.current = false;
      }
    }
  }, [filtersKey, preferencesKey, sort, latitude, longitude, areaLatitude, areaLongitude, areaRadius, radiusMeters]);

  const resetPages = useCallback(() => {
    setShownCount(EXPLORE_PAGE_SIZE);
    setListVersion((version) => version + 1);
  }, []);

  // A new search (filters, area, location) starts back at the first page
  useEffect(() => {
    resetPages();
    load();
  }, [load, resetPages]);

  // The refresh button starts over too, since the ranking can change entirely. Auto-refresh
  // (refreshIfStale) doesn't, so switching tabs keeps the user's place
  const refresh = useCallback(() => {
    resetPages();
    load();
  }, [load, resetPages]);

  // Memoized so the map doesn't re-render its markers on unrelated renders
  const spots = useMemo(() => allSpots.slice(0, shownCount), [allSpots, shownCount]);
  const hasMore = shownCount < allSpots.length;
  const showMore = useCallback(() => {
    setShownCount((count) => (count < allSpots.length ? count + EXPLORE_PAGE_SIZE : count));
  }, [allSpots.length]);

  // Reload stale spots when the user returns to Explore or to the app. Skipped before the first
  // load finishes and while one is running, so opening the screen doesn't fetch twice
  const loadRef = useRef(load);
  loadRef.current = load;
  const refreshIfStale = useCallback(() => {
    const last = updatedAtRef.current;
    if (loadingRef.current || last == null || Date.now() - last < AUTO_REFRESH_AFTER_MS) return;
    loadRef.current();
  }, []);

  // Tabs stay mounted, so only reload on app resume while Explore is the visible tab
  const focused = useRef(false);
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      refreshIfStale();
      return () => {
        focused.current = false;
      };
    }, [refreshIfStale]),
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && focused.current) refreshIfStale();
    });
    return () => subscription.remove();
  }, [refreshIfStale]);

  return {
    spots,
    /** Every spot that matched, including ones not shown yet */
    total: allSpots.length,
    hasMore,
    showMore,
    loading,
    error,
    updatedAt,
    refresh,
    /** Changes each time the list goes back to its first page */
    listVersion,
  };
}

/** True when any Explore filter is on. */
export function hasActiveFilters(filters?: ExploreFilters): boolean {
  if (!filters) return false;
  return Boolean(
    filters.quiet ||
      filters.noise ||
      filters.studyRooms ||
      filters.groupStudy ||
      filters.chargers ||
      filters.locationTypes?.length ||
      filters.priceRangeIds?.length,
  );
}
