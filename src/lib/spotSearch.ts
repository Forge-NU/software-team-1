
import { supabase } from './supabase'
import { mockExploreRows } from './mocks/exploreMocks'
import type { LocationRow } from './exploreRanking'
import { toSearchSpots, type SearchSpot } from './searchRanking'
import {
    CROWDING_OPTIONS,
    type SearchOrigin,
    type SpotSummary,
} from './checkIn'

// Keep mock search enabled until real Supabase search is tested.
export const USE_MOCK_SEARCH = false

/** Results per page; the next page loads as the list nears its end */
export const SEARCH_PAGE_SIZE = 20
const WALKING_METERS_PER_MINUTE = 80

// Use the same database relationships as Explore.
const SEARCH_SELECT = `
  location_id,
  name,
  location_type,
  campus,
  price_range_id,
  latitude,
  longitude,
  address ( street_one, city ),
  area ( noise_policy ),
  seating_area (
    seat_type,
    capacity_id,
    outlet_level_id
  ),
  post (
    created_at,
    crowd_level_id,
    noise_level_id,
    crowd_level ( label ),
    noise_level ( label ),
    post_photo ( storage_path, created_at )
  )
`

// Reuse the shared crowding labels from checkIn.ts.
function getStatus(crowdLevelId: number | null): {
    label: string
    tone: 'highlight' | 'neutral'
} | null {
    if (crowdLevelId == null) return null

    const option = CROWDING_OPTIONS.find(
        (item) => item.dbId === crowdLevelId
    )

    if (option) {
        return {
            label: option.label,
            tone: option.value === 'busy'
                ? 'highlight'
                : 'neutral',
        }
    }

    // The database has five crowd levels, but the check-in
    // form currently only exposes three of them.
    // Handle the remaining levels until the shared options
    // are expanded.
    if (crowdLevelId === 2) {
        return {
            label: 'Some seats',
            tone: 'neutral',
        }
    }

    if (crowdLevelId === 5) {
        return {
            label: 'Packed',
            tone: 'highlight',
        }
    }

    return null
}

// Convert a search result into the shared summary shown in lists.
function toSummary(
    spot: SearchSpot,
    row: LocationRow,
    origin: SearchOrigin
): SpotSummary {
    // Only display crowding and noise from recent reports.
    const status = spot.freshness === 'current'
        ? getStatus(spot.crowd_level_id)
        : null

    const outlets = row.seating_area.some(
        (area) =>
            area.outlet_level_id != null &&
            area.outlet_level_id >= 2
    )

    return {
        locationId: spot.location_id,
        seatingId: null,
        name: spot.name,
        locationName: spot.name,

        status: status?.label ?? null,
        statusTone: status?.tone,

        reportedAt: spot.freshness === 'current'
            ? spot.last_updated_at
            : null,

        noiseLabel: spot.freshness === 'current'
            ? spot.noise_level
            : null,

        outlets,

        // Hide walking time when actual location is unavailable.
        walkMinutes: origin.isFallback || spot.distance_meters == null
            ? null
            : Math.max(
                1,
                Math.round(
                    spot.distance_meters / WALKING_METERS_PER_MINUTE
                )
            ),
    }
}

// One page of search_locations: best name match first, then nearest to `origin`
async function searchSupabase(
    query: string,
    origin: SearchOrigin,
    page: number
): Promise<LocationRow[]> {
    const { data, error } = await supabase
        .rpc('search_locations', {
            query,
            lat: origin.latitude,
            lon: origin.longitude,
            result_limit: SEARCH_PAGE_SIZE,
            result_offset: page * SEARCH_PAGE_SIZE,
        })
        .select(SEARCH_SELECT)
        // Only the latest post is needed for the status and freshness
        .order('created_at', { referencedTable: 'post', ascending: false })
        .limit(1, { referencedTable: 'post' })

    if (error) {
        console.error('Supabase spot search error:', error)
        throw error
    }

    return (data ?? []) as unknown as LocationRow[]
}

/**
 * Shared search for Explore and Check-in, a page at a time (`page` counts from 0). Fewer than
 * SEARCH_PAGE_SIZE results means there are no more pages.
 */
export async function searchLocations(
    searchText: string,
    origin: SearchOrigin,
    page = 0
): Promise<SpotSummary[]> {
    const query = searchText.trim()

    if (!query) return []

    let rows: LocationRow[]

    if (USE_MOCK_SEARCH) {
        const lower = query.toLowerCase()

        rows = mockExploreRows()
            .filter((spot) => spot.name.toLowerCase().includes(lower))
            .slice(page * SEARCH_PAGE_SIZE, (page + 1) * SEARCH_PAGE_SIZE)
    } else {
        rows = await searchSupabase(query, origin, page)
    }

    // Keeps the database's order, so pages line up
    const spots = toSearchSpots(rows, origin, new Date())

    return spots.map((spot, index) => toSummary(spot, rows[index], origin))
}
