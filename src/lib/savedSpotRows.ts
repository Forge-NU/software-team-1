// Pure mapping for saved spots. Only pure, React-free imports, so the backend
// tests can run it (same approach as exploreRanking.ts).

import type { Address, Location } from "../types/location.ts";
import { type SpotFreshness, spotFreshness } from "./spotFormat.ts";

type LocationFields = Pick<
  Location,
  | "location_id"
  | "name"
  | "location_type"
  | "campus"
  | "latitude"
  | "longitude"
>;

type AddressFields = Pick<Address, "street_one" | "city">;

export interface SavedSpot extends LocationFields, AddressFields {
  /** When the user saved it. */
  saved_at: string;

  freshness: SpotFreshness;

  crowd_level_id: number | null;
  crowd_level: string | null;
  noise_level_id: number | null;
  noise_level: string | null;

  /** Time of the most recent report, even if it is no longer current. */
  last_updated_at: string | null;

  // B-23: Photo paths and URLs for saved spot cards.
  latest_photo_path?: string | null;
  latest_photo_url?: string | null;
  thumb_url?: string | null;
}

export interface SavedSpotPost {
  created_at: string;
  crowd_level_id: number;
  noise_level_id: number | null;
  crowd_level: { label: string } | null;
  noise_level: { label: string } | null;

  post_photo?: {
    storage_path: string;
    created_at: string;
  }[];
}

export interface SavedSpotRow {
  created_at: string;
  location:
    | (LocationFields & {
      address: AddressFields | null;
      post: SavedSpotPost[];
    })
    | null;
}

function latest(posts: SavedSpotPost[]): SavedSpotPost | null {
  let best: SavedSpotPost | null = null;

  for (const p of posts) {
    if (!best || p.created_at > best.created_at) {
      best = p;
    }
  }

  return best;
}

/**
 * Turns saved_spot rows into SavedSpots.
 * Uses spot freshness to describe how recent the latest report is.
 */
export function toSavedSpots(
  rows: SavedSpotRow[],
  now: Date,
): SavedSpot[] {
  const nowMs = now.getTime();

  return rows.flatMap((row) => {
    const loc = row.location;

    if (!loc) return [];

    const post = latest(
      loc.post.filter(
        (p) => Date.parse(p.created_at) <= nowMs,
      ),
    );

    // Find the newest photo from the latest post.
    const photo = [...(post?.post_photo ?? [])]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];

    return [
      {
        location_id: loc.location_id,
        name: loc.name,
        location_type: loc.location_type,
        campus: loc.campus,
        latitude: loc.latitude,
        longitude: loc.longitude,
        street_one: loc.address?.street_one ?? null,
        city: loc.address?.city ?? null,
        saved_at: row.created_at,

        freshness: spotFreshness(
          post?.created_at ?? null,
          nowMs,
        ),

        crowd_level_id: post?.crowd_level_id ?? null,
        crowd_level: post?.crowd_level?.label ?? null,
        noise_level_id: post?.noise_level_id ?? null,
        noise_level: post?.noise_level?.label ?? null,
        last_updated_at: post?.created_at ?? null,

        // B-23: URLs are populated by savedSpots.ts.
        latest_photo_path: photo?.storage_path ?? null,
        latest_photo_url: null,
        thumb_url: null,
      },
    ];
  });
}
