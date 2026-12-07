import { randomUUID } from 'expo-crypto'
import { avatarUrl } from './avatar'
import { supabase } from './supabase'
// Type only, so there's no runtime import cycle with votes.ts (which imports this file).
import type { VoteSummary } from './votes'

const BUCKET = 'post-photos'
const RECENT_PHOTO_LIMIT = 24
const SIGNED_URL_SECONDS = 60 * 60

const PHOTO_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
}

export interface PostPhoto {
  photo_id: number
  storage_path: string
  url: string
  created_at: string
}

export interface Post {
  post_id: number
  user_id: string
  location_id: number
  seating_id: number | null
  crowd_level_id: number
  noise_level_id: number | null
  wifi_mbps: number | null
  caption: string | null
  created_at: string
  author_name: string
  /** Public URL of the author's profile picture, or null. */
  author_avatar_url: string | null
  photos: PostPhoto[]
}

export interface RecentPhoto {
  photo_id: number
  post_id: number
  url: string
  created_at: string
  author_name: string
  /** Public URL of the author's profile picture, or null. */
  author_avatar_url: string | null
  caption: string | null
}

export interface CreatePostPhoto {
  data: Blob | ArrayBuffer
  contentType: string
}

export interface CreatePostInput {
  locationId: number
  seatingId?: number | null
  crowdLevelId: number
  noiseLevelId?: number | null
  wifiMbps?: number | null
  caption?: string | null
  photos: CreatePostPhoto[]
}

export type PostRecency = 'newest' | 'oldest'

/** Derived from crowd level: Empty/Quiet, Moderate, Busy/Packed. */
export type PostReview = 'positive' | 'negative' | 'neutral'

export interface PostListOptions {
  recency?: PostRecency
  review?: PostReview
}

const CROWD_BY_REVIEW: Record<PostReview, number[]> = {
  positive: [1, 2],
  neutral: [3],
  negative: [4, 5],
}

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
  post: { caption: string | null; users: { name: string; avatar_path: string | null } | null }
}

const POST_SELECT = `
  post_id, user_id, location_id, seating_id, crowd_level_id, noise_level_id, wifi_mbps, caption, created_at,
  users!post_user_id_fkey ( name, avatar_path ),
  post_photo ( photo_id, storage_path, created_at )
`

function extensionFor(contentType: string): string {
  const extension = PHOTO_TYPES[contentType]
  if (!extension) throw new Error('Photos must be jpeg, png, webp, or heic.')
  return extension
}

/** Signed URLs for post-photos paths, keyed by path. Throws if any can't be signed. */
export async function signedUrls(paths: string[]): Promise<Map<string, string>> {
  const urls = new Map<string, string>()
  if (paths.length === 0) return urls

  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(paths, SIGNED_URL_SECONDS)
  if (error) throw error

  for (const item of data ?? []) {
    if (!item.path || !item.signedUrl) throw new Error(item.error ?? 'Could not sign photo URL')
    urls.set(item.path, item.signedUrl)
  }
  for (const path of paths) {
    if (!urls.has(path)) throw new Error('Could not sign photo URL')
  }
  return urls
}

/**
 * Signs each spot's latest_photo_path into latest_photo_url, in one request. Unlike signedUrls,
 * a photo that can't be signed just leaves that spot without one.
 */
export async function withSignedPhotoUrls<T extends { latest_photo_path: string | null; latest_photo_url: string | null }>(
  spots: T[],
): Promise<T[]> {
  const paths = spots.flatMap((s) => (s.latest_photo_path ? [s.latest_photo_path] : []))
  if (paths.length === 0) return spots
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(paths, SIGNED_URL_SECONDS)
  if (error) throw error
  const urls = new Map(data.map((item) => [item.path, item.signedUrl]))
  return spots.map((s) => ({ ...s, latest_photo_url: s.latest_photo_path ? urls.get(s.latest_photo_path) ?? null : null }))
}

/** Uploads the photos, then saves the post. A failed upload never writes a post. */
export async function createPost(input: CreatePostInput): Promise<number> {
  if (input.photos.length < 1) throw new Error('A post needs at least one photo.')

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Sign in to post.')

  const uploaded: string[] = []
  try {
    for (const photo of input.photos) {
      const path = `${user.id}/${randomUUID()}.${extensionFor(photo.contentType)}`
      const { error } = await supabase.storage.from(BUCKET).upload(path, photo.data, {
        contentType: photo.contentType,
        upsert: false,
      })
      if (error) throw error
      uploaded.push(path)
    }

    const { data, error } = await supabase.rpc('create_post', {
      p_location_id: input.locationId,
      p_seating_id: input.seatingId ?? null,
      p_crowd_level_id: input.crowdLevelId,
      p_noise_level_id: input.noiseLevelId ?? null,
      p_wifi_mbps: input.wifiMbps ?? null,
      p_caption: input.caption ?? null,
      p_photo_paths: uploaded,
    })
    if (error) throw error
    return Number(data)
  } catch (err) {
    if (uploaded.length > 0) await supabase.storage.from(BUCKET).remove(uploaded)
    throw err
  }
}

/**
 * Posts at a spot, with a signed URL for each photo and the author's display name.
 * Defaults to newest first. `review` keeps only that crowd group.
 */
export async function getPostsForLocation(locationId: number, options: PostListOptions = {}): Promise<Post[]> {
  const recency = options.recency ?? 'newest'
  let query = supabase
    .from('post')
    .select(POST_SELECT)
    .eq('location_id', locationId)
    .order('created_at', { ascending: recency === 'oldest' })
    .order('created_at', { referencedTable: 'post_photo', ascending: true })
  if (options.review) query = query.in('crowd_level_id', CROWD_BY_REVIEW[options.review])

  const { data, error } = await query
  if (error) throw error

  const rows = (data ?? []) as unknown as PostRow[]
  const urls = await signedUrls(rows.flatMap((row) => row.post_photo.map((photo) => photo.storage_path)))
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
    photos: row.post_photo.map((photo) => ({
      photo_id: photo.photo_id,
      storage_path: photo.storage_path,
      url: urls.get(photo.storage_path) ?? '',
      created_at: photo.created_at,
    })),
  }))
}

/** Newest photos at a spot, for the photo strip. */
export async function getRecentPhotos(locationId: number, limit = RECENT_PHOTO_LIMIT): Promise<RecentPhoto[]> {
  const { data, error } = await supabase
    .from('post_photo')
    .select('photo_id, post_id, storage_path, created_at, post!inner(location_id, caption, users!post_user_id_fkey ( name, avatar_path ))')
    .eq('post.location_id', locationId)
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw error

  const rows = (data ?? []) as unknown as RecentPhotoRow[]
  const urls = await signedUrls(rows.map((row) => row.storage_path))
  return rows.map((row) => ({
    photo_id: row.photo_id,
    post_id: row.post_id,
    url: urls.get(row.storage_path) ?? '',
    created_at: row.created_at,
    author_name: row.post.users?.name ?? '',
    author_avatar_url: avatarUrl(row.post.users?.avatar_path),
    caption: row.post.caption,
  }))
}

/**
 * Deletes the post, then its files. The row is removed first so a caller who
 * can read but not delete someone else's post cannot remove their photos.
 */
export async function deletePost(postId: number): Promise<void> {
  const { data: photos, error: photosError } = await supabase
    .from('post_photo')
    .select('storage_path')
    .eq('post_id', postId)
  if (photosError) throw photosError

  const { data: deleted, error } = await supabase.from('post').delete().eq('post_id', postId).select('post_id')
  if (error) throw error
  if (!deleted?.length) return

  const paths = (photos ?? []).map((photo) => photo.storage_path)
  if (paths.length === 0) return
  const { error: storageError } = await supabase.storage.from(BUCKET).remove(paths)
  if (storageError) throw storageError
}

// Must match the limits checked in get_campus_feed.
const FEED_PAGE_SIZE = 20
const FEED_MAX_PAGE_SIZE = 100

/** Where the next feed page starts: the last post you already have. */
export interface FeedCursor {
  createdAt: string
  postId: number
}

export interface FeedPost {
  post_id: number
  location_id: number
  location_name: string
  user_id: string
  author_name: string
  /** Public URL of the author's profile picture, or null. */
  author_avatar_url: string | null
  crowd_level_id: number
  crowd_level: string
  noise_level_id: number | null
  noise_level: string | null
  caption: string | null
  created_at: string
  /** Signed URL of the post's first photo. Every feed post has one. */
  photo_url: string
  /** Totals and the signed-in user's own vote, so the card can show and change them. */
  votes: VoteSummary
}

export interface FeedPage {
  posts: FeedPost[]
  /** Pass this back to get the next page. Null when there are no more posts. */
  nextCursor: FeedCursor | null
}

export interface FeedOptions {
  cursor?: FeedCursor | null
  /** Posts per page, 1 to 100. Defaults to 20. */
  limit?: number
  /** Only posts by your friends (people who added you back). Defaults to false. */
  friendsOnly?: boolean
}

interface FeedRow {
  post_id: number
  location_id: number
  location_name: string
  user_id: string
  author_name: string
  author_avatar_path: string | null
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
 * Call it again with `nextCursor` (and the same `friendsOnly`) to load the next page.
 * Throws on an invalid limit or cursor without calling the database.
 */
export async function getCampusFeed(options: FeedOptions = {}): Promise<FeedPage> {
  const limit = options.limit ?? FEED_PAGE_SIZE
  if (!Number.isInteger(limit) || limit < 1 || limit > FEED_MAX_PAGE_SIZE) {
    throw new Error(`Invalid limit: ${limit}. Must be between 1 and ${FEED_MAX_PAGE_SIZE}.`)
  }

  const cursor = options.cursor ?? null
  if (cursor && (!cursor.createdAt || !Number.isInteger(cursor.postId))) {
    throw new Error('Invalid cursor: createdAt and postId must be set together.')
  }

  const { data, error } = await supabase.rpc('get_campus_feed', {
    p_before_created_at: cursor?.createdAt ?? null,
    p_before_post_id: cursor?.postId ?? null,
    p_limit: limit,
    // Only sent when on, so All posts still works against a database without the friends migration
    ...(options.friendsOnly ? { p_friends_only: true } : {}),
  })
  if (error) throw error

  const rows = (data ?? []) as FeedRow[]
  const urls = await signedUrls(rows.map((row) => row.photo_path))
  const posts = rows.map((row) => ({
    post_id: row.post_id,
    location_id: row.location_id,
    location_name: row.location_name,
    user_id: row.user_id,
    author_name: row.author_name,
    author_avatar_url: avatarUrl(row.author_avatar_path),
    crowd_level_id: row.crowd_level_id,
    crowd_level: row.crowd_level,
    noise_level_id: row.noise_level_id,
    noise_level: row.noise_level,
    caption: row.caption,
    created_at: row.created_at,
    photo_url: urls.get(row.photo_path) ?? '',
    votes: {
      upvotes: row.upvotes ?? 0,
      downvotes: row.downvotes ?? 0,
      score: row.vote_score ?? 0,
      myVote: row.my_vote === 1 ? 1 : row.my_vote === -1 ? -1 : null,
    } satisfies VoteSummary,
  }))

  // A full page means there may be more; a short page means we've reached the end.
  const last = rows[rows.length - 1]
  const nextCursor = rows.length === limit && last ? { createdAt: last.created_at, postId: last.post_id } : null
  return { posts, nextCursor }
}

// ---------- Paginated posts at a spot (B-21) ----------

const POSTS_PAGE_SIZE = 20

export interface PageOptions {
  cursor?: FeedCursor | null
  /** Items per page, 1 to 100. Defaults to 20. */
  limit?: number
}

export interface PostPageOptions extends PostListOptions, PageOptions {}

export interface PostPage<T> {
  posts: T[]
  /** Pass this back as `cursor` to get the next page. Null when there are no more. */
  nextCursor: FeedCursor | null
}

/** Vote columns for one post, as the database returns them. */
export interface VoteRow {
  upvotes: number
  downvotes: number
  vote_score: number
  my_vote: number | null
}

export type PostWithVoteRow = Post & { vote_row: VoteRow }

interface LocationPostRow extends VoteRow {
  post_id: number
  user_id: string
  location_id: number
  seating_id: number | null
  crowd_level_id: number
  noise_level_id: number | null
  wifi_mbps: number | null
  caption: string | null
  created_at: string
  author_name: string | null
  author_avatar_path: string | null
  photo_id: number | null
  photo_path: string | null
  photo_created_at: string | null
}

/** Throws on a limit outside 1 to 100 or a half-set cursor, without calling the database. */
export function checkPageInput(limit: number, cursor: FeedCursor | null): void {
  if (!Number.isInteger(limit) || limit < 1 || limit > FEED_MAX_PAGE_SIZE) {
    throw new Error(`Invalid limit: ${limit}. Must be between 1 and ${FEED_MAX_PAGE_SIZE}.`)
  }
  if (cursor && (!cursor.createdAt || !Number.isInteger(cursor.postId))) {
    throw new Error('Invalid cursor: createdAt and postId must be set together.')
  }
}

/** A full page means there may be more; a short page means it's the last one. */
export function nextCursorFor(rows: { created_at: string; post_id: number }[], limit: number): FeedCursor | null {
  const last = rows[rows.length - 1]
  return rows.length === limit && last ? { createdAt: last.created_at, postId: last.post_id } : null
}

/**
 * One page of posts at a spot, each with its first photo and vote columns, in one request.
 * Only this page's photos are signed. `recency` and `review` work as in getPostsForLocation.
 */
export async function getPostsPageForLocation(
  locationId: number,
  options: PostPageOptions = {},
): Promise<PostPage<PostWithVoteRow>> {
  const limit = options.limit ?? POSTS_PAGE_SIZE
  const cursor = options.cursor ?? null
  checkPageInput(limit, cursor)

  const { data, error } = await supabase.rpc('get_location_posts', {
    p_location_id: locationId,
    p_oldest_first: (options.recency ?? 'newest') === 'oldest',
    p_crowd_level_ids: options.review ? CROWD_BY_REVIEW[options.review] : null,
    p_cursor_created_at: cursor?.createdAt ?? null,
    p_cursor_post_id: cursor?.postId ?? null,
    p_limit: limit,
  })
  if (error) throw error

  const rows = (data ?? []) as LocationPostRow[]
  const urls = await signedUrls(rows.flatMap((row) => (row.photo_path ? [row.photo_path] : [])))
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
    // Only the first photo, so each page signs one URL per post.
    photos:
      row.photo_id != null && row.photo_path
        ? [{
            photo_id: row.photo_id,
            storage_path: row.photo_path,
            url: urls.get(row.photo_path) ?? '',
            created_at: row.photo_created_at ?? row.created_at,
          }]
        : [],
    vote_row: {
      upvotes: row.upvotes,
      downvotes: row.downvotes,
      vote_score: row.vote_score,
      my_vote: row.my_vote,
    },
  }))

  return { posts, nextCursor: nextCursorFor(rows, limit) }
}