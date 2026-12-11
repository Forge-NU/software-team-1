
import { z } from 'zod'
import { plural } from './spotFormat'
import { supabase } from './supabase'
import { mockDb } from './mocks/profileMocks'
import { crowdLabels, noiseLabels } from './spot'
import { AMENITIES, AmenityId } from '../constants/lookups'
import type { CheckIn, Preferences, Profile } from '../types/profile'
import { avatarUrl } from './avatar'
import { checkPageInput, nextCursorFor, signedUrls, type FeedCursor, type PageOptions } from './posts'
import { signOut as authSignOut } from './auth'


// Set to true to run the Profile and Settings screens against ./mocks/profileMocks instead of Supabase.
export const USE_MOCK_DATA = false;

export const MAX_NAME_LENGTH = 40;
/** Matches the check on users.bio. */
export const MAX_BIO_LENGTH = 160;

const SCHOOLS_BY_DOMAIN: Record<string, string> = {
  "northeastern.edu": "Northeastern University",
};

function schoolFromEmail(email: string | null | undefined): string | null {
  const domain = email?.split("@")[1]?.toLowerCase();
  return domain ? SCHOOLS_BY_DOMAIN[domain] ?? null : null;
}

// ---------- API ----------

function validateName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length === 0) throw new Error("Enter a name.");
  if (trimmed.length > MAX_NAME_LENGTH) {
    throw new Error(`Names can be up to ${MAX_NAME_LENGTH} characters.`);
  }
  return trimmed;
}

/** Returns null when nobody is signed in. */
export async function getMyProfile(): Promise<Profile | null> {
  if (USE_MOCK_DATA) return { ...mockDb.profile };

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const [userResult, savedResult, statsResult, friendResult, requestResult] = await Promise.all([
    supabase.from('users').select('name, bio, avatar_path, is_private').eq('user_id', user.id).maybeSingle(),
    // RLS limits saved_spot to the caller's own rows
    supabase.from('saved_spot').select('location_id', { count: 'exact', head: true }),
    supabase.rpc('get_my_profile_stats'),
    supabase.rpc('friend_count', { p_user_id: user.id }),
    supabase.rpc('get_friend_requests'),
  ])
  if (userResult.error) throw userResult.error
  if (savedResult.error) throw savedResult.error
  // Stats and friend counts are extra: if they fail, the profile still loads and shows "–"
  if (statsResult.error) console.error('Failed to load profile stats', statsResult.error)
  if (friendResult.error) console.error('Failed to load friend count', friendResult.error)
  if (requestResult.error) console.error('Failed to load friend requests', requestResult.error)
  const stats = statsResult.error ? null : statsResult.data?.[0] ?? { check_in_count: 0, upvote_total: 0, downvote_total: 0 }

  return {
    userId: user.id,
    displayName: userResult.data?.name ?? null,
    email: user.email ?? null,
    school: schoolFromEmail(user.email),
    memberSince: user.created_at ?? null,
    savedCount: savedResult.count ?? 0,
    bio: userResult.data?.bio ?? null,
    isPrivate: userResult.data?.is_private ?? false,
    checkInCount: stats?.check_in_count ?? null,
    upvoteTotal: stats?.upvote_total ?? null,
    downvoteTotal: stats?.downvote_total ?? null,
    friendCount: friendResult.error ? null : ((friendResult.data as number | null) ?? 0),
    requestCount: requestResult.error ? null : ((requestResult.data as unknown[] | null) ?? []).length,
    avatarUrl: avatarUrl(userResult.data?.avatar_path),
  }
}

/** Saves About Me and returns what was saved. An empty bio is saved as null. */
export async function updateBio(bio: string): Promise<string | null> {
  const trimmed = bio.trim();
  if (trimmed.length > MAX_BIO_LENGTH) {
    throw new Error(`About Me can be up to ${MAX_BIO_LENGTH} characters.`);
  }
  const saved = trimmed || null;

  if (USE_MOCK_DATA) {
    mockDb.profile = { ...mockDb.profile, bio: saved };
    return saved;
  }

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("You are signed out. Sign in again to continue.");

  const { error } = await supabase.from("users").update({ bio: saved }).eq(
    "user_id",
    user.id,
  );
  if (error) throw error;
  return saved;
}

/** Makes your profile private or public. Private profiles show only name, picture and About Me to non-friends. */
export async function updatePrivacy(isPrivate: boolean): Promise<boolean> {
  if (USE_MOCK_DATA) {
    mockDb.profile = { ...mockDb.profile, isPrivate };
    return isPrivate;
  }

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("You are signed out. Sign in again to continue.");

  const { error } = await supabase.from("users").update({ is_private: isPrivate }).eq("user_id", user.id);
  if (error) throw error;
  return isPrivate;
}

export async function updateDisplayName(name: string): Promise<string> {
  const trimmed = validateName(name);

  if (USE_MOCK_DATA) {
    mockDb.profile = { ...mockDb.profile, displayName: trimmed };
    return trimmed;
  }

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("You are signed out. Sign in again to continue.");

  const normalized = trimmed.toLowerCase();
  const email = user.email?.toLowerCase();
  if (
    normalized === "student" ||
    (email && (normalized === email || normalized === email.split("@")[0]))
  ) {
    throw new Error(
      "Choose a display name that is not your email, email prefix, or Student.",
    );
  }

  const { error } = await supabase.from("users").update({ name: trimmed }).eq(
    "user_id",
    user.id,
  );
  if (error) throw error;
  return trimmed;
}

/** A row from get_my_check_ins or get_user_check_ins. */
export interface CheckInRow {
  post_id: number
  location_id: number
  location_name: string
  crowd_level_id: number
  noise_level_id: number | null
  created_at: string
  photo_count: number
  vote_score: number
}

export interface CheckInPage {
  checkIns: CheckIn[];
  /** Pass this back as `cursor` to get the next page. Null when there are no more. */
  nextCursor: FeedCursor | null;
}

/** One page of the signed-in user's posts, newest first, with vote score and spot name. */
export async function getMyCheckIns(
  options: PageOptions = {},
): Promise<CheckInPage> {
  if (USE_MOCK_DATA) {
    return { checkIns: [...mockDb.checkIns], nextCursor: null };
  }

  const limit = options.limit ?? 20;
  const cursor = options.cursor ?? null;
  checkPageInput(limit, cursor);

  const { data, error } = await supabase.rpc("get_my_check_ins", {
    p_cursor_created_at: cursor?.createdAt ?? null,
    p_cursor_post_id: cursor?.postId ?? null,
    p_limit: limit,
  });
  if (error) throw error;

  const rows = (data ?? []) as CheckInRow[]
  return { checkIns: await toCheckIns(rows), nextCursor: nextCursorFor(rows, limit) }
}

/** Turns get_my_check_ins or get_user_check_ins rows into cards, with each post's caption and photo. */
export async function toCheckIns(rows: CheckInRow[]): Promise<CheckIn[]> {
  const extras = await getCheckInExtras(rows.map((row) => row.post_id))
  return rows.map((row) => ({
    postId: String(row.post_id),
    locationId: row.location_id,
    locationName: row.location_name ?? "Unknown spot",
    createdAt: row.created_at,
    score: row.vote_score ?? 0,
    details: [
      crowdLabels[row.crowd_level_id],
      row.noise_level_id != null ? noiseLabels[row.noise_level_id] : undefined,
      row.photo_count > 0 ? plural(row.photo_count, "photo") : undefined,
    ].filter((d): d is string => Boolean(d)),
    caption: extras.get(row.post_id)?.caption ?? null,
    photoUrl: extras.get(row.post_id)?.photoUrl ?? null,
  }))
}

interface CheckInExtras {
  caption: string | null;
  photoUrl: string | null;
}

/**
 * Each post's caption and a signed URL for its first photo. These are extras: if they
 * fail, the check-ins still show, just without captions and photos.
 */
async function getCheckInExtras(
  postIds: number[],
): Promise<Map<number, CheckInExtras>> {
  const extras = new Map<number, CheckInExtras>();
  if (postIds.length === 0) return extras;

  const { data, error } = await supabase
    .from("post")
    .select("post_id, caption, post_photo ( storage_path, created_at )")
    .in("post_id", postIds)
    .order("created_at", { referencedTable: "post_photo", ascending: true })
    .limit(1, { referencedTable: "post_photo" });
  if (error) {
    console.error("Could not load check-in captions and photos", error);
    return extras;
  }

  const firstPhoto = new Map<number, string>();
  for (const row of data ?? []) {
    const path = row.post_photo[0]?.storage_path;
    if (path) firstPhoto.set(row.post_id, path);
  }

  // Photos are extra: if signing fails, the cards show without them
  let urls = new Map<string, string>();
  try {
    urls = await signedUrls([...firstPhoto.values()]);
  } catch (e) {
    console.error("Could not load check-in photos", e);
  }

  for (const row of data ?? []) {
    const path = firstPhoto.get(row.post_id);
    extras.set(row.post_id, {
      caption: row.caption,
      photoUrl: path ? urls.get(path) ?? null : null,
    });
  }
  return extras;
}

// ---------- Study preferences (B-7) ----------

const PREFERENCES_TABLE = "user_preferences";

const AMENITY_IDS = Object.keys(AMENITIES) as [AmenityId, ...AmenityId[]];

const PreferencesSchema = z.object({
  preferredNoise: z.number().int().min(1).max(5).nullable(),
  preferredAmenities: z.array(z.enum(AMENITY_IDS)),
  notifySavedUpdates: z.boolean(),
}) satisfies z.ZodType<Preferences>;

export const NO_PREFERENCES: Preferences = {
  preferredNoise: null,
  preferredAmenities: [],
  notifySavedUpdates: false,
};

let mockPreferences: Preferences = { ...NO_PREFERENCES };

interface PreferencesRow {
  preferred_noise: number | null;
  preferred_amenities: string[] | null;
  notify_saved_updates: boolean;
}

function fromRow(row: PreferencesRow): Preferences {
  return PreferencesSchema.parse({
    preferredNoise: row.preferred_noise,
    // Drop values this app version doesn't know, so a new amenity added later can't break reads
    preferredAmenities: (row.preferred_amenities ?? []).filter((
      a,
    ): a is AmenityId => Object.hasOwn(AMENITIES, a)),
    notifySavedUpdates: row.notify_saved_updates,
  });
}

/** A short summary like "Quiet · Outlets · Wi-Fi", or null when nothing is set. */
export function summarizePreferences(prefs: Preferences): string | null {
  const parts = [
    prefs.preferredNoise != null
      ? noiseLabels[prefs.preferredNoise]
      : undefined,
    ...prefs.preferredAmenities.map((a) => AMENITIES[a]),
  ].filter((p): p is string => Boolean(p));
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** The signed-in user's preferences. A new user has none, which is not an error. */
export async function getPreferences(): Promise<Preferences> {
  if (USE_MOCK_DATA) return { ...mockPreferences };

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("You are signed out. Sign in again to continue.");

  const { data, error } = await supabase
    .from(PREFERENCES_TABLE)
    .select("preferred_noise, preferred_amenities, notify_saved_updates")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) throw error;
  return data ? fromRow(data as PreferencesRow) : { ...NO_PREFERENCES };
}

/**
 * Saves only the fields passed in (e.g. just the Settings notification toggle),
 * and returns the full saved preferences.
 */
export async function updatePreferences(
  changes: Partial<Preferences>,
): Promise<Preferences> {
  const valid = PreferencesSchema.partial().parse(changes);

  if (USE_MOCK_DATA) {
    mockPreferences = { ...mockPreferences, ...valid };
    return { ...mockPreferences };
  }

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("You are signed out. Sign in again to continue.");

  const row: Record<string, unknown> = { user_id: user.id };
  if (valid.preferredNoise !== undefined) {
    row.preferred_noise = valid.preferredNoise;
  }
  if (valid.preferredAmenities !== undefined) {
    row.preferred_amenities = valid.preferredAmenities;
  }
  if (valid.notifySavedUpdates !== undefined) {
    row.notify_saved_updates = valid.notifySavedUpdates;
  }

  // Creates the row on first save; afterwards only the columns sent here change
  const { data, error } = await supabase
    .from(PREFERENCES_TABLE)
    .upsert(row, { onConflict: "user_id" })
    .select("preferred_noise, preferred_amenities, notify_saved_updates")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Your preferences weren’t saved. Try again.");
  return fromRow(data as PreferencesRow);
}

export async function signOut(): Promise<void> {
  if (USE_MOCK_DATA) return;

  const { error } = await authSignOut();

  if (error) throw error;
}
