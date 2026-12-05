import { supabase } from "./supabase";
import { EXPLORE_SELECT } from "./explore";
import type { LocationRow } from "./exploreRanking";
import { signedThumbnailUrls } from "./photoThumbnails";
import { type SearchSpot, toSearchSpots } from "./searchRanking";

export type { SearchSpot } from "./searchRanking";

const PHOTO_BUCKET = "post-photos";
const SIGNED_URL_SECONDS = 60 * 60;

export interface SearchParams {
  query: string;
  latitude?: number | null;
  longitude?: number | null;
  limit?: number;
}

/**
 * Searches spots by name.
 * Returns original photo URLs and thumbnail URLs.
 */
export async function searchSpots(
  params: SearchParams,
): Promise<SearchSpot[]> {
  const query = params.query.trim();

  if (!query) return [];

  const origin = params.latitude != null &&
      params.longitude != null
    ? {
      latitude: params.latitude,
      longitude: params.longitude,
    }
    : null;

  const { data, error } = await supabase
    .rpc("search_locations", {
      query,
      lat: origin?.latitude ?? null,
      lon: origin?.longitude ?? null,
      result_limit: params.limit ?? 20,
    })
    .select(EXPLORE_SELECT)
    .order("created_at", {
      referencedTable: "post",
      ascending: false,
    })
    .limit(1, {
      referencedTable: "post",
    })
    .order("created_at", {
      referencedTable: "post.post_photo",
      ascending: false,
    })
    .limit(1, {
      referencedTable: "post.post_photo",
    });

  if (error) throw error;

  const spots = toSearchSpots(
    data as unknown as LocationRow[],
    origin,
    new Date(),
  );

  const paths = spots.flatMap((spot) =>
    spot.latest_photo_path ? [spot.latest_photo_path] : []
  );

  if (paths.length === 0) return spots;

  const [originals, thumbs] = await Promise.all([
    supabase.storage
      .from(PHOTO_BUCKET)
      .createSignedUrls(paths, SIGNED_URL_SECONDS),

    signedThumbnailUrls(paths),
  ]);

  if (originals.error) throw originals.error;

  const urls = new Map(
    (originals.data ?? []).map((item) => [
      item.path,
      item.signedUrl,
    ]),
  );

  return spots.map((spot) => ({
    ...spot,

    latest_photo_url: spot.latest_photo_path
      ? urls.get(spot.latest_photo_path) ?? null
      : null,

    thumb_url: spot.latest_photo_path
      ? thumbs.get(spot.latest_photo_path) ?? null
      : null,
  }));
}
