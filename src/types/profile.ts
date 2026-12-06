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
  friendCount: number | null
  /** People who added you and are waiting for you to add them back. */
  requestCount: number | null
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
  status: FriendStatus
}

/** What another user's profile shows. */
export interface PublicProfile extends UserSummary {
  memberSince: string
  friendCount: number
  updateCount: number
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
}

export interface Preferences {
  /** A noise level id, or null for no preference. */
  preferredNoise: number | null
  preferredAmenities: AmenityId[]
  notifySavedUpdates: boolean
}
