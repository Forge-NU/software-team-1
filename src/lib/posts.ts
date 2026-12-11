
import { randomUUID } from 'expo-crypto'
import { avatarUrl } from './avatar'
import { supabase } from './supabase'
import { signedThumbnailUrls } from './photoThumbnails'
import type { VoteSummary } from './votes'

const BUCKET = "post-photos";
const RECENT_PHOTO_LIMIT = 24;
const SIGNED_URL_SECONDS = 60 * 60;
const MAX_THUMBNAIL_BYTES = 50_000;

const PHOTO_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
};

export interface PostPhoto {
  photo_id: number;
  storage_path: string;
  url: string;
  thumb_url?: string | null;
  created_at: string;
}

export interface Post {
  post_id: number
  /** Null on an anonymous post whose author you can't see (you're not their friend). */
  user_id: string | null
  location_id: number
  seating_id: number | null
  crowd_level_id: number
  noise_level_id: number | null
  wifi_mbps: number | null
  caption: string | null
  created_at: string
  /** Empty on an anonymous post whose author you can't see. */
  author_name: string
  /** Public URL of the author's profile picture, or null. */
  author_avatar_url: string | null
  /** The author chose to post anonymously. Only they and their friends see their name. */
  is_anonymous: boolean
  photos: PostPhoto[]
}

export interface RecentPhoto {
  photo_id: number
  post_id: number
  url: string
  thumb_url?: string | null
  created_at: string
  author_name: string
  author_avatar_url: string | null
  caption: string | null
}
export interface CreatePostPhoto {
  data: Blob | ArrayBuffer;
  contentType: string;
  thumbnailData: ArrayBuffer;
}

export interface CreatePostInput {
  locationId: number;
  seatingId?: number | null;
  crowdLevelId: number;
  noiseLevelId?: number | null;
  wifiMbps?: number | null;
  caption?: string | null;
  /** Hide your name from everyone but your friends. */
  anonymous?: boolean;
  photos: CreatePostPhoto[];
}

export type PostRecency = "newest" | "oldest";

/** Derived from crowd level: Empty/Quiet, Moderate, Busy/Packed. */
export type PostReview = "positive" | "negative" | "neutral";

export interface PostListOptions {
  recency?: PostRecency;
  review?: PostReview;
}

const CROWD_BY_REVIEW: Record<PostReview, number[]> = {
  positive: [1, 2],
  neutral: [3],
  negative: [4, 5],
};

interface PostRow {
  post_id: number
  user_id: string
  location_id: number
  seating_id: number | null
  crowd_level_id: number
  noise_level_id: number | null
  wifi_mbps: number | null
  caption: string | null
  created_at: string
  users: { name: string; avatar_path: string | null } | null
  post_photo: { photo_id: number; storage_path: string; created_at: string }[]
}

interface RecentPhotoRow {
  photo_id: number
  post_id: number
  storage_path: string
  created_at: string
  caption: string | null
  author_name: string | null
  author_avatar_path: string | null
}

const POST_SELECT = `
  post_id, user_id, location_id, seating_id, crowd_level_id, noise_level_id, wifi_mbps, caption, created_at,
  users!post_user_id_fkey ( name, avatar_path ),
  post_photo ( photo_id, storage_path, created_at )
`;

function extensionFor(contentType: string): string {
  const extension = PHOTO_TYPES[contentType];

  if (!extension) {
    throw new Error("Photos must be jpeg, png, webp, or heic.");
  }

  return extension;
}

/** Signed URLs for post-photos paths, keyed by path. Throws if any can't be signed. */
export async function signedUrls(paths: string[]): Promise<Map<string, string>> {
  const urls = new Map<string, string>()
  if (paths.length === 0) return urls

  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrls(paths, SIGNED_URL_SECONDS);

  if (error) throw error;

  for (const item of data ?? []) {
    if (!item.path || !item.signedUrl) {
      throw new Error(item.error ?? "Could not sign photo URL");
    }

    urls.set(item.path, item.signedUrl);
  }

  for (const path of paths) {
    if (!urls.has(path)) {
      throw new Error("Could not sign photo URL");
    }
  }

  return urls;
}

/**
 * Uploads original photos and thumbnails before creating the post.
 * Removes uploaded files if the post fails.
 */
/**
 * Signs original photos and thumbnails for spot list screens.
 */
export async function withSignedPhotoUrls<
  T extends {
    latest_photo_path: string | null
    latest_photo_url: string | null
    thumb_url?: string | null
  },
>(spots: T[]): Promise<T[]> {
  const paths = spots.flatMap((s) =>
    s.latest_photo_path ? [s.latest_photo_path] : []
  )

  if (paths.length === 0) return spots

  const [originals, thumbs] = await Promise.all([
    supabase.storage
      .from(BUCKET)
      .createSignedUrls(paths, SIGNED_URL_SECONDS),
    signedThumbnailUrls(paths),
  ])

  if (originals.error) throw originals.error

  const urls = new Map(
    (originals.data ?? []).map((item) => [
      item.path,
      item.signedUrl,
    ])
  )

  return spots.map((s) => ({
    ...s,
    latest_photo_url: s.latest_photo_path
      ? urls.get(s.latest_photo_path) ?? null
      : null,
    thumb_url: s.latest_photo_path
      ? thumbs.get(s.latest_photo_path) ?? null
      : null,
  }))
}

/**
 * Uploads original photos and thumbnails before creating the post.
 * Removes uploaded files if the post fails.
 */
export async function createPost(
  input: CreatePostInput,
): Promise<number> {
  if (!input.photos.length) {
    throw new Error('A post needs at least one photo.')
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("Sign in to post.");
  }

  const uploaded: string[] = [];
  const photoPaths: string[] = [];
  const thumbnailPaths: string[] = [];

  try {
    for (const photo of input.photos) {
      // Check the thumbnail size before uploading.
      if (
        !photo.thumbnailData?.byteLength ||
        photo.thumbnailData.byteLength >= MAX_THUMBNAIL_BYTES
      ) {
        throw new Error("Thumbnail must be under 50 KB.");
      }

      // The original and thumbnail share the same ID.
      const id = randomUUID();

      const path = `${user.id}/${id}.${extensionFor(photo.contentType)}`;

      const thumbnailPath = `${user.id}/${id}-thumb.jpg`;

      // Upload the original photo for the gallery.
      const { error } = await supabase.storage
        .from(BUCKET)
        .upload(path, photo.data, {
          contentType: photo.contentType,
          upsert: false,
        });

      if (error) throw error;

      uploaded.push(path);
      photoPaths.push(path);

      // Upload the smaller image for list screens.
      const { error: thumbError } = await supabase.storage
        .from(BUCKET)
        .upload(thumbnailPath, photo.thumbnailData, {
          contentType: "image/jpeg",
          upsert: false,
        });

      if (thumbError) throw thumbError;

      uploaded.push(thumbnailPath);
      thumbnailPaths.push(thumbnailPath);
    }

    // Save both image paths in the database.
    const { data, error } = await supabase.rpc(
      "create_post_with_thumbnails",
      {
        p_location_id: input.locationId,
        p_seating_id: input.seatingId ?? null,
        p_crowd_level_id: input.crowdLevelId,
        p_noise_level_id: input.noiseLevelId ?? null,
        p_wifi_mbps: input.wifiMbps ?? null,
        p_caption: input.caption ?? null,
        p_photo_paths: photoPaths,
        p_thumbnail_paths: thumbnailPaths,
        p_anonymous: input.anonymous ?? false,
      },
    );

    if (error) throw error;

    return Number(data);
  } catch (err) {
    // Clean up uploaded files if creating the post fails.
    if (uploaded.length) {
      const { error: cleanupError } = await supabase.storage
        .from(BUCKET)
        .remove(uploaded);

      if (cleanupError) {
        console.warn("Could not clean up uploaded photos:", cleanupError);
      }
    }

    throw err;
  }
}

/**
 * Posts at a spot, with signed URLs for original photos
 * and thumbnails.
 */
export async function getPostsForLocation(
  locationId: number,
  options: PostListOptions = {},
): Promise<Post[]> {
  const recency = options.recency ?? "newest";

  let query = supabase
    .from("post")
    .select(POST_SELECT)
    .eq("location_id", locationId)
    .order("created_at", {
      ascending: recency === "oldest",
    })
    .order("created_at", {
      referencedTable: "post_photo",
      ascending: true,
    });

  if (options.review) {
    query = query.in(
      "crowd_level_id",
      CROWD_BY_REVIEW[options.review],
    );
  }

  const { data, error } = await query;

  if (error) throw error;

  const rows = (data ?? []) as unknown as PostRow[];

  const paths = rows.flatMap((row) =>
    row.post_photo.map((photo) => photo.storage_path)
  );

  const [urls, thumbs] = await Promise.all([
    signedUrls(paths),
    signedThumbnailUrls(paths),
  ]);

  return rows.map((row) => ({
    post_id: row.post_id,
    user_id: row.user_id,
    location_id: row.location_id,
    seating_id: row.seating_id,
    crowd_level_id: row.crowd_level_id,
    noise_level_id: row.noise_level_id,
    wifi_mbps: row.wifi_mbps,
    caption: row.caption,
    created_at: row.created_at,
    author_name: row.users?.name ?? '',
    author_avatar_url: avatarUrl(row.users?.avatar_path),
    is_anonymous: false,
    photos: row.post_photo.map((photo) => ({
      photo_id: photo.photo_id,
      storage_path: photo.storage_path,
      url: urls.get(photo.storage_path) ?? "",
      thumb_url: thumbs.get(photo.storage_path) ?? null,
      created_at: photo.created_at,
    })),
  }));
}

/** Newest photos at a spot, for the photo strip. */
export async function getRecentPhotos(
  locationId: number,
  limit = RECENT_PHOTO_LIMIT,
): Promise<RecentPhoto[]> {
  // An RPC rather than a direct read, so the author is blanked on anonymous posts you can't see.
  const { data, error } = await supabase.rpc('get_recent_photos', {
    p_location_id: locationId,
    p_limit: limit,
  })

  if (error) throw error

  const rows = (data ?? []) as unknown as RecentPhotoRow[]
  const paths = rows.map((row) => row.storage_path)

  const [urls, thumbs] = await Promise.all([
    signedUrls(paths),
    signedThumbnailUrls(paths),
  ])

  return rows.map((row) => ({
    photo_id: row.photo_id,
    post_id: row.post_id,
    url: urls.get(row.storage_path) ?? "",
    thumb_url: thumbs.get(row.storage_path) ?? null,
    created_at: row.created_at,
    author_name: row.author_name ?? '',
    author_avatar_url: avatarUrl(row.author_avatar_path),
    caption: row.caption,
  }));
}

/**
 * Deletes the post, then its original photos and thumbnails.
 * The row is removed first so unauthorized users cannot
 * remove someone else's photos.
 */
export async function deletePost(
  postId: number,
): Promise<void> {
  const { data: photos, error: photosError } = await supabase
    .from("post_photo")
    .select("storage_path, thumbnail_path")
    .eq("post_id", postId);

  if (photosError) throw photosError;

  const { data: deleted, error } = await supabase
    .from("post")
    .delete()
    .eq("post_id", postId)
    .select("post_id");

  if (error) throw error;
  if (!deleted?.length) return;

  // Include both the original photo and its thumbnail.
  const paths = (photos ?? []).flatMap((photo) => [
    photo.storage_path,
    ...(photo.thumbnail_path ? [photo.thumbnail_path] : []),
  ]);

  if (paths.length === 0) return;

  const { error: storageError } = await supabase.storage
    .from(BUCKET)
    .remove([...new Set(paths)]);

  if (storageError) throw storageError;
}

// Must match the limits checked in get_campus_feed.
const FEED_PAGE_SIZE = 20;
const FEED_MAX_PAGE_SIZE = 100;

/** Where the next feed page starts. */
export interface FeedCursor {
  createdAt: string;
  postId: number;
}

export interface FeedPost {
  post_id: number
  location_id: number
  location_name: string
  /** Null on an anonymous post whose author you can't see. */
  user_id: string | null
  /** Null on an anonymous post whose author you can't see. */
  author_name: string | null
  author_avatar_url: string | null
  is_anonymous: boolean
  crowd_level_id: number
  crowd_level: string
  noise_level_id: number | null
  noise_level: string | null
  caption: string | null
  created_at: string
  photo_url: string
  thumb_url?: string | null
  votes: VoteSummary
}

export interface FeedPage {
  posts: FeedPost[];
  nextCursor: FeedCursor | null;
}

export interface FeedOptions {
  cursor?: FeedCursor | null;
  /** Posts per page, 1 to 100. Defaults to 20. */
  limit?: number;
  savedOnly?: boolean;
  /** Only posts by your friends (people who added you back). Defaults to false. */
  friendsOnly?: boolean;
  /** Only this user's posts (their profile). Leave off for everyone's. */
  authorId?: string;
}

interface FeedRow {
  post_id: number
  location_id: number
  location_name: string
  user_id: string | null
  author_name: string | null
  author_avatar_path: string | null
  is_anonymous: boolean
  crowd_level_id: number
  crowd_level: string
  noise_level_id: number | null
  noise_level: string | null
  caption: string | null
  created_at: string
  photo_path: string
  upvotes: number | null
  downvotes: number | null
  vote_score: number | null
  my_vote: number | null
}

/**
 * Recent check-ins across campus, newest first, for the Feed tab.
 * Returns original photo URLs and thumbnail URLs.
 * Call it again with `nextCursor` (and the same `friendsOnly`) to load the next page.
 * Throws on an invalid limit or cursor without calling the database.
 */
export async function getCampusFeed(
  options: FeedOptions = {},
): Promise<FeedPage> {
  const limit = options.limit ?? FEED_PAGE_SIZE;

  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > FEED_MAX_PAGE_SIZE
  ) {
    throw new Error(
      `Invalid limit: ${limit}. Must be between 1 and ${FEED_MAX_PAGE_SIZE}.`,
    );
  }

  const cursor = options.cursor ?? null;

  if (
    cursor &&
    (!cursor.createdAt || !Number.isInteger(cursor.postId))
  ) {
    throw new Error(
      "Invalid cursor: createdAt and postId must be set together.",
    );
  }

  const { data, error } = await supabase.rpc(
    "get_campus_feed",
    {
      p_before_created_at: cursor?.createdAt ?? null,
      p_before_post_id: cursor?.postId ?? null,
      p_limit: limit,
      p_saved_only: options.savedOnly ?? false,
      // Only sent when on, so All posts still works against a database without the friends migration
      ...(options.friendsOnly ? { p_friends_only: true } : {}),
      // Same for the author filter, which comes with the user profile migration
      ...(options.authorId ? { p_author_id: options.authorId } : {}),
    },
  );

  if (error) throw error;

  const rows = (data ?? []) as FeedRow[];
  const paths = rows.map((row) => row.photo_path);

  const [urls, thumbs] = await Promise.all([
    signedUrls(paths),
    signedThumbnailUrls(paths),
  ]);

  const posts = rows.map((row) => ({
    post_id: row.post_id,
    location_id: row.location_id,
    location_name: row.location_name,
    user_id: row.user_id,
    author_name: row.author_name,
    author_avatar_url: avatarUrl(row.author_avatar_path),
    is_anonymous: row.is_anonymous,
    crowd_level_id: row.crowd_level_id,
    crowd_level: row.crowd_level,
    noise_level_id: row.noise_level_id,
    noise_level: row.noise_level,
    caption: row.caption,
    created_at: row.created_at,

    photo_url: urls.get(row.photo_path) ?? '',
    thumb_url: thumbs.get(row.photo_path) ?? null,
    votes: {
      upvotes: row.upvotes ?? 0,
      downvotes: row.downvotes ?? 0,
      score: row.vote_score ?? 0,
      myVote: row.my_vote === 1 ? 1 : row.my_vote === -1 ? -1 : null,
    } satisfies VoteSummary,
  }))


  const last = rows[rows.length - 1];

  const nextCursor = rows.length === limit && last
    ? {
      createdAt: last.created_at,
      postId: last.post_id,
    }
    : null;

  return { posts, nextCursor };
}

// ---------- Paginated posts at a spot (B-21) ----------

const POSTS_PAGE_SIZE = 20;

export interface PageOptions {
  cursor?: FeedCursor | null;
  limit?: number;
}

export interface PostPageOptions extends PostListOptions, PageOptions {}

export interface PostPage<T> {
  posts: T[];
  nextCursor: FeedCursor | null;
}

/** Vote columns for one post. */
export interface VoteRow {
  upvotes: number;
  downvotes: number;
  vote_score: number;
  my_vote: number | null;
}

export type PostWithVoteRow = Post & {
  vote_row: VoteRow;
};

interface LocationPostRow extends VoteRow {
  post_id: number
  user_id: string | null
  location_id: number
  seating_id: number | null
  crowd_level_id: number
  noise_level_id: number | null
  wifi_mbps: number | null
  caption: string | null
  created_at: string
  author_name: string | null
  author_avatar_path: string | null
  is_anonymous: boolean
  photo_id: number | null
  photo_path: string | null
  photo_created_at: string | null
}

/** Validates the page limit and cursor. */
export function checkPageInput(
  limit: number,
  cursor: FeedCursor | null,
): void {
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > FEED_MAX_PAGE_SIZE
  ) {
    throw new Error(
      `Invalid limit: ${limit}. Must be between 1 and ${FEED_MAX_PAGE_SIZE}.`,
    );
  }

  if (
    cursor &&
    (!cursor.createdAt || !Number.isInteger(cursor.postId))
  ) {
    throw new Error(
      "Invalid cursor: createdAt and postId must be set together.",
    );
  }
}

/** A full page means there may be more results. */
export function nextCursorFor(
  rows: { created_at: string; post_id: number }[],
  limit: number,
): FeedCursor | null {
  const last = rows[rows.length - 1];

  return rows.length === limit && last
    ? {
      createdAt: last.created_at,
      postId: last.post_id,
    }
    : null;
}

/**
 * One page of posts at a spot, including original photos,
 * thumbnails, and vote columns.
 */
export async function getPostsPageForLocation(
  locationId: number,
  options: PostPageOptions = {},
): Promise<PostPage<PostWithVoteRow>> {
  const limit = options.limit ?? POSTS_PAGE_SIZE;
  const cursor = options.cursor ?? null;

  checkPageInput(limit, cursor);

  const { data, error } = await supabase.rpc(
    "get_location_posts",
    {
      p_location_id: locationId,
      p_oldest_first: (options.recency ?? "newest") === "oldest",
      p_crowd_level_ids: options.review
        ? CROWD_BY_REVIEW[options.review]
        : null,
      p_cursor_created_at: cursor?.createdAt ?? null,
      p_cursor_post_id: cursor?.postId ?? null,
      p_limit: limit,
    },
  );

  if (error) throw error;

  const rows = (data ?? []) as LocationPostRow[];

  const paths = rows.flatMap((row) => row.photo_path ? [row.photo_path] : []);

  const [urls, thumbs] = await Promise.all([
    signedUrls(paths),
    signedThumbnailUrls(paths),
  ]);

  const posts = rows.map((row) => ({
    post_id: row.post_id,
    user_id: row.user_id,
    location_id: row.location_id,
    seating_id: row.seating_id,
    crowd_level_id: row.crowd_level_id,
    noise_level_id: row.noise_level_id,
    wifi_mbps: row.wifi_mbps,
    caption: row.caption,
    created_at: row.created_at,

    author_name: row.author_name ?? '',
    author_avatar_url: avatarUrl(row.author_avatar_path),
    is_anonymous: row.is_anonymous,
    // Only the first photo is needed for the list preview.
    photos:
      row.photo_id != null && row.photo_path
        ? [{
            photo_id: row.photo_id,
            storage_path: row.photo_path,
            url: urls.get(row.photo_path) ?? '',
            thumb_url: thumbs.get(row.photo_path) ?? null,
            created_at: row.photo_created_at ?? row.created_at,
          }]
        : [],

    vote_row: {
      upvotes: row.upvotes,
      downvotes: row.downvotes,
      vote_score: row.vote_score,
      my_vote: row.my_vote,
    },
  }));

  return {
    posts,
    nextCursor: nextCursorFor(rows, limit),
  };
}
