import { avatarUrl } from './avatar'
import { supabase } from './supabase'
import { checkPageInput, nextCursorFor, type PageOptions } from './posts'
import { toCheckIns, type CheckInPage, type CheckInRow } from './profile'
import type { FriendStatus, PublicProfile, UserSummary } from '../types/profile'

// Friends live in public.follow: a row (A, B) means "A added B", and two people
// are friends once both have added each other (see the friends migration).

/** Shorter queries return no results, so callers can skip the request. */
export const MIN_SEARCH_LENGTH = 2

interface UserRow {
  user_id: string
  name: string
  avatar_path: string | null
  status: FriendStatus
}

const toUser = (row: UserRow): UserSummary => ({
  userId: row.user_id,
  name: row.name,
  avatarUrl: avatarUrl(row.avatar_path),
  status: row.status,
})

async function currentUserId(): Promise<string> {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('You are signed out. Sign in again to continue.')
  return user.id
}

/** People whose name contains the query, best matches first. Never includes you. */
export async function searchUsers(query: string, limit = 20): Promise<UserSummary[]> {
  const q = query.trim()
  if (q.length < MIN_SEARCH_LENGTH) return []
  const { data, error } = await supabase.rpc('search_users', { p_query: q, p_limit: limit })
  if (error) throw error
  return ((data ?? []) as UserRow[]).map(toUser)
}

/** Null when the user doesn't exist (e.g. they deleted their account). */
export async function getUserProfile(userId: string): Promise<PublicProfile | null> {
  const { data, error } = await supabase.rpc('get_user_profile', { p_user_id: userId })
  if (error) throw error
  const row = (data as (UserRow & { created_at: string; friend_count: number; update_count: number; bio: string | null; is_private: boolean; can_view_content: boolean })[] | null)?.[0]
  if (!row) return null
  return {
    ...toUser(row),
    memberSince: row.created_at,
    friendCount: row.friend_count,
    updateCount: row.update_count,
    bio: row.bio?.trim() || null,
    isPrivate: row.is_private,
    canViewContent: row.can_view_content,
  }
}

/** One page of a user's posts, newest first. */
export async function getUserCheckIns(userId: string, options: PageOptions = {}): Promise<CheckInPage> {
  const limit = options.limit ?? 20
  const cursor = options.cursor ?? null
  checkPageInput(limit, cursor)

  const { data, error } = await supabase.rpc('get_user_check_ins', {
    p_user_id: userId,
    p_cursor_created_at: cursor?.createdAt ?? null,
    p_cursor_post_id: cursor?.postId ?? null,
    p_limit: limit,
  })
  if (error) throw error

  const rows = (data ?? []) as CheckInRow[]
  return { checkIns: await toCheckIns(rows), nextCursor: nextCursorFor(rows, limit) }
}

/** The signed-in user's friends, most recently friended first. */
export async function getFriends(): Promise<UserSummary[]> {
  const { data, error } = await supabase.rpc('get_friends', { p_user_id: await currentUserId() })
  if (error) throw error
  return ((data ?? []) as UserRow[]).map(toUser)
}

/** People who added you and are waiting for you to add them back, newest first. */
export async function getFriendRequests(): Promise<UserSummary[]> {
  const { data, error } = await supabase.rpc('get_friend_requests')
  if (error) throw error
  return ((data ?? []) as UserRow[]).map(toUser)
}

/**
 * Adds someone: sends a request, or accepts theirs if they already added you.
 * Returns your new status with them. Adding twice is harmless.
 */
export async function addFriend(userId: string, current: FriendStatus): Promise<FriendStatus> {
  const me = await currentUserId()
  const { error } = await supabase
    .from('follow')
    .upsert({ follower_id: me, following_id: userId }, { onConflict: 'follower_id,following_id', ignoreDuplicates: true })
  if (error) throw error
  return current === 'incoming' ? 'friends' : 'requested'
}

/** Unfriends, cancels your request, or declines theirs. Removes both directions, so nothing is left pending. */
export async function removeFriend(userId: string): Promise<void> {
  const me = await currentUserId()
  const { error } = await supabase
    .from('follow')
    .delete()
    .or(
      `and(follower_id.eq.${me},following_id.eq.${userId}),and(follower_id.eq.${userId},following_id.eq.${me})`,
    )
  if (error) throw error
}
