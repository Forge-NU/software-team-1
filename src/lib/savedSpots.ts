import { withSignedPhotoUrls } from './posts'
import { supabase } from './supabase'
import { type SavedSpot, type SavedSpotRow, toSavedSpots } from './savedSpotRows'

export type { SavedSpot } from "./savedSpotRows";

const PHOTO_BUCKET = "post-photos";
const SIGNED_URL_SECONDS = 60 * 60;

const SAVED_SELECT = `
  created_at,
  location (
    location_id, name, location_type, campus, latitude, longitude,
    address ( street_one, city ),
    post (
      created_at, crowd_level_id, noise_level_id, crowd_level ( label ), noise_level ( label ),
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
 * The user's saved spots, most recently saved first, each with its latest
 * report, that report's time (freshness) and its newest photo.
 * One query, plus one request to sign the photos, however many spots.
 */
export async function listSavedSpots(
  now: Date = new Date(),
): Promise<SavedSpot[]> {
  const userId = await currentUserId();

  const { data, error } = await supabase
    .from("saved_spot")
    .select(SAVED_SELECT)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    // Only the latest post per location, and its newest photo, are needed.
    .order('created_at', { referencedTable: 'location.post', ascending: false })
    .limit(1, { referencedTable: 'location.post' })
    .order('created_at', { referencedTable: 'location.post.post_photo', ascending: false })
    .limit(1, { referencedTable: 'location.post.post_photo' })
  if (error) throw error
  const spots = toSavedSpots((data ?? []) as unknown as SavedSpotRow[], now)
  try {
    return await withSignedPhotoUrls(spots)
  } catch (e) {
    // Photos are decoration here; the list is still useful without them.
    console.error('Could not sign saved spot photos:', e)
    return spots
  }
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
