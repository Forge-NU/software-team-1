
import { supabase } from './supabase'
import { signedThumbnailUrls } from './photoThumbnails'
import {
  type ExploreFilters,
  type ExploreSpot,
  type LocationRow,
  MAX_RANKED_SPOTS,
  type RankPreferences,
  rankSpots,
} from './exploreRanking'

export type { ExploreFilters, ExploreSpot } from './exploreRanking'

export interface ExploreParams {
  latitude: number
  longitude: number
  radiusMeters?: number
  filters?: ExploreFilters
  search?: string
  sort?: 'best' | 'distance'
  limit?: number
  /** The user's study preferences, to personalize 'best' (B-25). */
  preferences?: RankPreferences | null
  /** Where card distances are measured from. */
  origin?: { latitude: number; longitude: number } | null
}

const PHOTO_BUCKET = 'post-photos'
const SIGNED_URL_SECONDS = 60 * 60
const NEARBY_PAGE_SIZE = 100

export const EXPLORE_SELECT = `
  location_id, name, location_type, campus, price_range_id, latitude, longitude,
  address ( street_one, city ),
  area ( noise_policy ),
  seating_area ( seat_type, capacity_id, outlet_level_id ),
  post (
    created_at, crowd_level_id, noise_level_id, crowd_level ( label ), noise_level ( label ),
    post_photo ( storage_path, created_at )
  )
`

/** Retrieves one page of nearby locations, nearest first. */
async function nearbyPage(
  params: ExploreParams,
  radiusMeters: number,
  after: LocationRow | null,
): Promise<LocationRow[]> {
  const f = params.filters ?? {}

  const { data, error } = await supabase
    .rpc('nearby_locations', {
      lat: params.latitude,
      lon: params.longitude,
      radius_m: radiusMeters,
      name_filter: params.search?.trim() || null,
      location_type_filter:
        f.locationTypes?.length === 1 ? f.locationTypes[0] : null,
      price_range_filter:
        f.priceRangeIds?.length === 1 ? f.priceRangeIds[0] : null,
      after_latitude: after?.latitude ?? null,
      after_longitude: after?.longitude ?? null,
      after_location_id: after?.location_id ?? null,
      page_size: NEARBY_PAGE_SIZE,
    })
    .select(EXPLORE_SELECT)
    .order('created_at', {
      referencedTable: 'post',
      ascending: false,
    })
    .limit(1, {
      referencedTable: 'post',
    })
    .order('created_at', {
      referencedTable: 'post.post_photo',
      ascending: false,
    })
    .limit(1, {
      referencedTable: 'post.post_photo',
    })

  if (error) throw error

  return data as unknown as LocationRow[]
}

/**
 * Retrieves and ranks nearby spots across multiple pages.
 * Signs original photos and thumbnails for display.
 */
export async function exploreSpots(
  params: ExploreParams,
): Promise<ExploreSpot[]> {
  const radiusMeters = params.radiusMeters ?? 2000
  const rows: LocationRow[] = []

  // Retrieve all nearby pages up to the ranking limit.
  for (;;) {
    const page = await nearbyPage(
      params,
      radiusMeters,
      rows.at(-1) ?? null,
    )

    rows.push(...page)

    if (
      page.length < NEARBY_PAGE_SIZE ||
      rows.length >= MAX_RANKED_SPOTS
    ) {
      break
    }
  }

  const spots = rankSpots(rows, {
    ...params,
    radiusMeters,
    limit: params.limit ?? MAX_RANKED_SPOTS,
  })

  const paths = spots.flatMap((spot) =>
    spot.latest_photo_path ? [spot.latest_photo_path] : [],
  )

  if (paths.length === 0) return spots

  // B-23: Retrieve original and thumbnail URLs.
  const [originals, thumbs] = await Promise.all([
    supabase.storage
      .from(PHOTO_BUCKET)
      .createSignedUrls(paths, SIGNED_URL_SECONDS),

    signedThumbnailUrls(paths),
  ])

  if (originals.error) throw originals.error

  const urls = new Map(
    (originals.data ?? []).map((item) => [
      item.path,
      item.signedUrl,
    ]),
  )

  return spots.map((spot) => ({
    ...spot,

    latest_photo_url: spot.latest_photo_path
      ? urls.get(spot.latest_photo_path) ?? null
      : null,

    thumb_url: spot.latest_photo_path
      ? thumbs.get(spot.latest_photo_path) ?? null
      : null,
  }))
}
