// Shared profile types, used by the profile API, screens, context and mocks.
import type { AmenityId } from '../constants/lookups'

export interface Profile {
  userId: string
  displayName: string | null
  email: string | null
  school: string | null
  /** When the account was created (ISO string). */
  memberSince: string | null
  savedCount: number | null
  /** About Me. Null when the user hasn't written one. */
  bio: string | null
  /** All of the user's check-ins, not just the loaded page. */
  checkInCount: number | null
  /** How many upvotes the user's check-ins have, all added up. */
  upvoteTotal: number | null
  /** How many downvotes the user's check-ins have, all added up. */
  downvoteTotal: number | null
  friendCount: number | null
  /** Private profiles only show posts and counts to friends. Name, picture and About Me stay visible. */
  isPrivate: boolean
  /** People who added you and are waiting for you to add them back. */
  requestCount: number | null
  /** Public URL of the profile picture. Null shows the initial instead. */
  avatarUrl: string | null
}

/**
 * Your relationship to another user. Two people are friends once both have added each other;
 * 'requested' means you added them, 'incoming' means they added you.
 */
export type FriendStatus = 'self' | 'none' | 'requested' | 'incoming' | 'friends'

/** A person in search results, your friends list or your requests. */
export interface UserSummary {
  userId: string
  name: string
  /** Public URL of the profile picture. Null shows the initial instead. */
  avatarUrl: string | null
  status: FriendStatus
}

/** What another user's profile shows. */
export interface PublicProfile extends UserSummary {
  memberSince: string
  /** Null while the profile is private and you aren't friends. */
  friendCount: number | null
  /** Null while the profile is private and you aren't friends. */
  updateCount: number | null
  /** Private profiles only show their posts and counts to friends. Name, picture and About Me stay visible. */
  isPrivate: boolean
  /** False when the profile is private and you aren't friends. */
  canViewContent: boolean
  /** About Me. Null when they haven't written one. */
  bio: string | null
}

/** One of the user's own posts, as listed on the Profile screen. */
export interface CheckIn {
  postId: string
  locationId: number
  locationName: string
  createdAt: string
  /** Upvotes minus downvotes. */
  score: number
  /** e.g. ['Quiet', 'Silent', '1 photo'] */
  details: string[]
  caption: string | null
  /** A signed URL for the check-in's first photo, or null when it has none. */
  photoUrl: string | null
}

export interface Preferences {
  /** A noise level id, or null for no preference. */
  preferredNoise: number | null
  preferredAmenities: AmenityId[]
  notifySavedUpdates: boolean
}
