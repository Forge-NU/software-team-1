import { supabase } from "./supabase";
import { signedThumbnailUrls } from "./photoThumbnails";
import {
  type SavedSpot,
  type SavedSpotRow,
  toSavedSpots,
} from "./savedSpotRows";

export type { SavedSpot } from "./savedSpotRows";

const PHOTO_BUCKET = "post-photos";
const SIGNED_URL_SECONDS = 60 * 60;

const SAVED_SELECT = `
  created_at,
  location (
    location_id, name, location_type, campus, latitude, longitude,
    address ( street_one, city ),
    post (
      created_at,
      crowd_level_id,
      noise_level_id,
      crowd_level ( label ),
      noise_level ( label ),
      post_photo ( storage_path, created_at )
    )
  )
`;

async function currentUserId(): Promise<string> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("Sign in to save spots.");
  }

  return user.id;
}

/**
 * Bookmarks a spot.
 * Saving an already saved spot is a no-op.
 */
export async function saveSpot(
  locationId: number,
): Promise<void> {
  const userId = await currentUserId();

  const { error } = await supabase
    .from("saved_spot")
    .upsert(
      {
        user_id: userId,
        location_id: locationId,
      },
      {
        onConflict: "user_id,location_id",
        ignoreDuplicates: true,
      },
    );

  if (error) throw error;
}

/**
 * Removes a bookmark.
 */
export async function unsaveSpot(
  locationId: number,
): Promise<void> {
  const userId = await currentUserId();

  const { error } = await supabase
    .from("saved_spot")
    .delete()
    .eq("user_id", userId)
    .eq("location_id", locationId);

  if (error) throw error;
}

/**
 * Returns saved spots with their latest report
 * and signed photo and thumbnail URLs.
 */
export async function listSavedSpots(
  now: Date = new Date(),
): Promise<SavedSpot[]> {
  const userId = await currentUserId();

  const { data, error } = await supabase
    .from("saved_spot")
    .select(SAVED_SELECT)
    .eq("user_id", userId)
    .order("created_at", {
      ascending: false,
    })
    // Only retrieve the latest post.
    .order("created_at", {
      referencedTable: "location.post",
      ascending: false,
    })
    .limit(1, {
      referencedTable: "location.post",
    })
    // Only retrieve the latest photo.
    .order("created_at", {
      referencedTable: "location.post.post_photo",
      ascending: false,
    })
    .limit(1, {
      referencedTable: "location.post.post_photo",
    });

  if (error) throw error;

  const spots = toSavedSpots(
    (data ?? []) as unknown as SavedSpotRow[],
    now,
  );

  const paths = spots.flatMap((spot) =>
    spot.latest_photo_path ? [spot.latest_photo_path] : []
  );

  if (paths.length === 0) return spots;

  // Retrieve both original and thumbnail URLs.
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

/**
 * Whether the current user has saved a location.
 */
export async function isSpotSaved(
  locationId: number,
): Promise<boolean> {
  const userId = await currentUserId();

  const { count, error } = await supabase
    .from("saved_spot")
    .select("location_id", {
      count: "exact",
      head: true,
    })
    .eq("user_id", userId)
    .eq("location_id", locationId);

  if (error) throw error;

  return (count ?? 0) > 0;
}
