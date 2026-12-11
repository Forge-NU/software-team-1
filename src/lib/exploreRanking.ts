// Pure filtering and ranking for Explore. Imports only types and other pure, React-free
// modules (with .ts extensions), so the backend Deno tests can run it.

import type { Address, Location } from "../types/location.ts";
import { getMostCommonValues } from "./mostCommon.ts";
import {
  isRecent,
  RECENT_MINUTES,
  type SpotFreshness,
  spotFreshness,
} from "./spotFormat.ts";

// searchRanking.ts and savedSpotRows.ts import it (and latest) from here.
export { RECENT_MINUTES }

// Lookup ids from seed_lookups. Update these if those rows change.
/** noise_level 'Quiet'; Silent and Quiet count as quiet. */
export const QUIET_NOISE_LEVEL_ID = 2;

/** capacity 'Small (2-4)'; this size or larger fits a group. */
export const GROUP_CAPACITY_ID = 2;

/** outlet_level 'Some'; Some and Plenty count as having chargers. */
export const CHARGERS_OUTLET_LEVEL_ID = 2;

/** crowd_level runs from 'Empty' to 'Packed'. */
export const EMPTY_CROWD_LEVEL_ID = 1;
export const PACKED_CROWD_LEVEL_ID = 5;

// B-25: study preferences nudge 'best' ranking. A boost only ever adds to the score, so
// preferences reorder spots but never hide one, and no preferences means no change.
/** Added when the spot's noise matches the preferred noise exactly; half when one level off. */
export const NOISE_PREFERENCE_BOOST = 0.1
/** Added for each preferred amenity the spot is known to have. Unknown amenities add nothing. */
export const AMENITY_PREFERENCE_BOOST = 0.05

export interface ExploreFilters {
  quiet?: boolean;
  /** Only spots whose current noise report matches; spots with no current report are left out. */
  noise?: 'Quiet' | 'Moderate' | 'Loud';
  studyRooms?: boolean;
  groupStudy?: boolean;
  locationTypes?: string[];
  chargers?: boolean;
  priceRangeIds?: number[];
}

/**
 * The parts of a user's study preferences that affect ranking. A Preferences object
 * from profile.ts fits this shape (kept local so this file stays free of app imports).
 */
export interface RankPreferences {
  /** A noise_level id, or null for no preference. */
  preferredNoise: number | null
  /** Amenity ids, e.g. 'outlets'. */
  preferredAmenities: readonly string[]
}

/** The most spots rankSpots returns. Explore ranks every spot in range and shows them a page at a time */
export const MAX_RANKED_SPOTS = 100

export interface RankOptions {
  /** Center of the searched area; closeness scores from here */
  latitude: number
  longitude: number
  radiusMeters: number
  /** Where distance_meters is measured from (the user), when searching somewhere else. Defaults to the center */
  origin?: { latitude: number; longitude: number } | null
  filters?: ExploreFilters
  sort?: 'best' | 'distance'
  limit?: number
  now?: Date
  /** The signed-in user's study preferences; omit for no personalization. */
  preferences?: RankPreferences | null
}

type LocationFields = Pick<
  Location,
  | "location_id"
  | "name"
  | "location_type"
  | "campus"
  | "price_range_id"
  | "latitude"
  | "longitude"
>;

export interface PostRow extends Rankings {
  created_at: string;
  post_photo: {
    storage_path: string;
    created_at: string;
  }[];
}

interface Rankings {
  crowd_level_id: number;
  noise_level_id: number | null;
  crowd_level: { label: string } | null;
  noise_level: { label: string } | null;
}

export interface LocationRow extends LocationFields {
  address: Pick<Address, "street_one" | "city"> | null;
  area: { noise_policy: string | null }[];
  seating_area: {
    seat_type: string;
    capacity_id: number;
    outlet_level_id: number;
  }[];
  post: PostRow[];
}

export interface ExploreSpot
  extends LocationFields, Pick<Address, "street_one" | "city"> {
  distance_meters: number;
  freshness: SpotFreshness;
  crowd_level_id: number | null;
  crowd_level: string | null;
  noise_level_id: number | null;
  noise_level: string | null;

  /** Most recent post, even if it is no longer current. */
  last_updated_at: string | null;

  /** Path in the private post-photos bucket. */
  latest_photo_path: string | null;
  latest_photo_url: string | null;

  // Smaller image for Explore and other list screens.
  thumb_url?: string | null;

  score: number;
}

export function distanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const rad = Math.PI / 180;

  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) *
      Math.cos(lat2 * rad) *
      Math.sin(((lng2 - lng1) * rad) / 2) ** 2;

  return 2 * 6371000 * Math.asin(Math.sqrt(a));
}

/** The item with the newest created_at, or null when there are none. */
export function latest<T extends { created_at: string }>(items: T[]): T | null {
  let best: T | null = null
  for (const item of items) if (!best || item.created_at > best.created_at) best = item
  return best
}

/**
 * Extra score from the user's study preferences (B-25). Never negative.
 *
 *   noise      the spot's current noise report, or Quiet (2) when there is none but an
 *              area's noise_policy mentions quiet or silent. Exact match adds the full
 *              NOISE_PREFERENCE_BOOST, one level off adds half, otherwise nothing.
 *              Unknown noise adds nothing.
 *   amenities  AMENITY_PREFERENCE_BOOST per preferred amenity the spot is known to have.
 *              Only outlets have data so far (seating_area.outlet_level_id, Some or more);
 *              Wi-Fi, whiteboards and food add nothing until B-10 adds their data.
 */
export function preferenceBoost(
  row: LocationRow,
  currentNoiseLevelId: number | null,
  prefs: RankPreferences | null | undefined,
): number {
  if (!prefs) return 0
  let boost = 0

  if (prefs.preferredNoise != null) {
    const quietPolicy = row.area.some((a) => /quiet|silent/i.test(a.noise_policy ?? ''))
    const noise = currentNoiseLevelId ?? (quietPolicy ? QUIET_NOISE_LEVEL_ID : null)
    if (noise != null) {
      const levelsOff = Math.abs(noise - prefs.preferredNoise)
      if (levelsOff === 0) boost += NOISE_PREFERENCE_BOOST
      else if (levelsOff === 1) boost += NOISE_PREFERENCE_BOOST / 2
    }
  }

  for (const amenity of prefs.preferredAmenities) {
    if (amenity === 'outlets' && row.seating_area.some((s) => s.outlet_level_id >= CHARGERS_OUTLET_LEVEL_ID)) {
      boost += AMENITY_PREFERENCE_BOOST
    }
    // Other amenities have no data yet, so they neither boost nor penalize.
  }

  return boost
}

/**
 * Filter definitions:
 *   quiet        current noise ranking is Silent/Quiet (<= 2);
 *                with no current noise report, use quiet/silent area policies
 *   groupStudy   a seating area for 2+ people, or a study room
 *   chargers     a seating area with Some or Plenty outlets (>= 2)
 *   price        locations with unknown price are excluded
 *
 * "Current" means a post within RECENT_MINUTES; the latest one wins.
 * 'best' scores lower crowd (50%), freshness (20%) and closeness (30%), so spots without
 * a current post only score on closeness, plus a small boost for matching the user's
 * study preferences (see preferenceBoost). 'distance' is nearest first.
 */
export function rankSpots(
  rows: LocationRow[],
  opts: RankOptions,
): ExploreSpot[] {
  const f = opts.filters ?? {};
  const now = (opts.now ?? new Date()).getTime();
  const windowMs = RECENT_MINUTES * 60_000;
  const spots: ExploreSpot[] = [];

  for (const row of rows) {
    // The radius is applied server side by nearby_locations, which does not return the
    // distance itself. This is only for display and the closeness score.
    const fromCenter = distanceMeters(opts.latitude, opts.longitude, row.latitude, row.longitude)
    const distance = opts.origin
      ? distanceMeters(opts.origin.latitude, opts.origin.longitude, row.latitude, row.longitude)
      : fromCenter
    if (f.locationTypes?.length && !f.locationTypes.includes(row.location_type)) continue
    if (f.priceRangeIds?.length && (row.price_range_id == null || !f.priceRangeIds.includes(row.price_range_id))) continue
    if (f.groupStudy && !row.seating_area.some((s) => s.capacity_id >= GROUP_CAPACITY_ID || s.seat_type === 'study_room')) continue
    if (f.studyRooms && !row.seating_area.some((s) => s.seat_type === 'study_room')) continue
    if (f.chargers && !row.seating_area.some((s) => s.outlet_level_id >= CHARGERS_OUTLET_LEVEL_ID)) continue

    const [isCurrent, rankings] = getRankings(row.post, now)
    const post = latest(row.post.filter((p) => Date.parse(p.created_at) <= now))
    const age = post ? now - Date.parse(post.created_at) : Infinity

    if (f.noise) {
      const level = isCurrent ? rankings?.noise_level_id ?? null : null
      const matches =
        level != null &&
        (f.noise === 'Quiet' ? level <= QUIET_NOISE_LEVEL_ID : f.noise === 'Moderate' ? level === 3 : level >= 4)
      if (!matches) continue
    }

    if (f.quiet) {
      const quietPolicy = row.area.some((a) =>
        /quiet|silent/i.test(a.noise_policy ?? "")
      );

      const noise = isCurrent ? rankings?.noise_level_id ?? null : null;

      if (
        noise == null ? !quietPolicy : noise > QUIET_NOISE_LEVEL_ID
      ) {
        continue;
      }
    }

    const photo = latest(row.post.flatMap((p) => p.post_photo))
    const currentNoise = isCurrent ? rankings?.noise_level_id ?? null : null
    const score =
      0.3 * Math.max(0, 1 - fromCenter / Math.max(opts.radiusMeters, 1)) +
      // Only current rankings score, a stale fallback is for display, not ranking
      (isCurrent && rankings ? (0.5 * (PACKED_CROWD_LEVEL_ID - rankings.crowd_level_id)) / (PACKED_CROWD_LEVEL_ID - EMPTY_CROWD_LEVEL_ID) + 0.2 * (1 - age / windowMs) : 0) +
      preferenceBoost(row, currentNoise, opts.preferences)

    spots.push({
      location_id: row.location_id,
      name: row.name,
      location_type: row.location_type,
      campus: row.campus,
      price_range_id: row.price_range_id,
      latitude: row.latitude,
      longitude: row.longitude,
      street_one: row.address?.street_one ?? null,
      city: row.address?.city ?? null,
      distance_meters: distance,

      freshness: spotFreshness(
        post?.created_at ?? null,
        now,
      ),

      crowd_level_id: rankings?.crowd_level_id ?? null,
      crowd_level: rankings?.crowd_level?.label ?? null,
      noise_level_id: rankings?.noise_level_id ?? null,
      noise_level: rankings?.noise_level?.label ?? null,

      // Rankings may come from different posts.
      last_updated_at: post?.created_at ?? null,

      latest_photo_path: photo?.storage_path ?? null,
      latest_photo_url: null,

      score,
    });
  }

  spots.sort((a, b) =>
    (opts.sort === 'distance' ? 0 : b.score - a.score) || a.distance_meters - b.distance_meters || a.location_id - b.location_id,
  )
  return spots.slice(0, Math.min(Math.max(opts.limit ?? 20, 1), MAX_RANKED_SPOTS))
}

function getRankings(
  posts: PostRow[],
  now: number,
): [boolean, Rankings | null] {
  // Posts dated after now are ignored for rankings.
  const pastPosts = posts.filter(
    (p) => Date.parse(p.created_at) <= now,
  );

  const currentPosts = pastPosts.filter((p) => isRecent(p.created_at, now));

  // If there are no current posts, fall back to the latest post.
  if (currentPosts.length === 0) {
    return [false, latest(pastPosts)]
  }

  // Get the most common individual rankings among current posts,
  // or the latest one if there is a tie.
  const newestFirst = [...currentPosts].sort(
    (a, b) =>
      Date.parse(b.created_at) -
      Date.parse(a.created_at),
  );

  const mostCommonValues = getMostCommonValues(
    newestFirst,
    ["crowd_level_id", "noise_level_id"],
  );

  const rankings: Rankings | null = mostCommonValues.crowd_level_id !== null
    ? {
      crowd_level_id: mostCommonValues.crowd_level_id,

      noise_level_id: mostCommonValues.noise_level_id,

      crowd_level: currentPosts.find(
        (p) =>
          p.crowd_level_id ===
            mostCommonValues.crowd_level_id,
      )?.crowd_level ?? null,

      noise_level: currentPosts.find(
        (p) =>
          p.noise_level_id ===
            mostCommonValues.noise_level_id,
      )?.noise_level ?? null,
    }
    : null;

  return [true, rankings];
}
