// Display helpers for spot cards, map callouts and spot detail. Pure, no React.

const METERS_PER_MILE = 1609.344
export const RECENT_MINUTES = 90
export const STALE_STATUS_HOURS = 24

/** "0.3 mi". With `long`, "0.3 miles" for screen readers. */
/** "1 photo", "3 photos". Pass `pluralWord` for irregular plurals. */
export function plural(n: number, word: string, pluralWord = `${word}s`): string {
  return `${n} ${n === 1 ? word : pluralWord}`
}

/** A poster's name as shown on posts and photos; people without one show as "Anonymous". */
export function authorName(name: string | null | undefined): string {
  return name || 'Anonymous'
}

export function formatDistance(meters: number, long = false): string {
  const miles = meters / METERS_PER_MILE
  if (miles < 0.1) return long ? 'less than 0.1 miles' : '< 0.1 mi'
  const value = miles < 10 ? miles.toFixed(1) : String(Math.round(miles))
  return long ? `${value} miles` : `${value} mi`
}

/** "just now", "12 min ago", "3 hr ago", "yesterday", "4 days ago". With `long`, units are spelled out. */
export function formatTimeAgo(iso: string, now = Date.now(), long = false): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000))
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return long ? `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} ago` : `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return long ? `${hours} ${hours === 1 ? 'hour' : 'hours'} ago` : `${hours} hr ago`
  const days = Math.floor(hours / 24)
  return days === 1 ? 'Yesterday' : `${days} days ago`
}

/** True while a post's crowd and noise still count as current (RECENT_MINUTES, same window as rankSpots). */
export function isRecent(iso: string | null, now = Date.now(), recentMinutes = RECENT_MINUTES): boolean {
  if (!iso) return false
  return now - Date.parse(iso) < recentMinutes * 60_000
}

export type SpotFreshness = 'current' | 'stale' | 'outdated'

export function spotFreshness(lastUpdatedAt: string | null, now = Date.now()): SpotFreshness {
  if (isRecent(lastUpdatedAt, now)) return 'current'
  if (isRecent(lastUpdatedAt, now, STALE_STATUS_HOURS * 60)) return 'stale'
  return 'outdated'
}

/**
 * When a report stops reading as fresh on the card. Crowds change fast, so a report is only
 * "fresh" for a short while; after `agingHours` it's outdated and the crowd pill is hidden.
 * Separate from RECENT_MINUTES, which decides what counts as current for ranking.
 */
export const FRESHNESS_THRESHOLDS = {
  freshMinutes: 30,
  agingHours: STALE_STATUS_HOURS,
}

export type FreshnessThresholds = typeof FRESHNESS_THRESHOLDS

/** How the card labels a report's age: fresh, getting old, outdated, or no reports at all. */
export type FreshnessStatus = 'fresh' | 'aging' | 'outdated' | 'none'

/** Worked out from the report time and `now`, so a card left on screen ages without a refetch. */
export function freshnessStatus(
  lastUpdatedAt: string | null,
  now = Date.now(),
  thresholds: FreshnessThresholds = FRESHNESS_THRESHOLDS,
): FreshnessStatus {
  if (!lastUpdatedAt) return 'none'
  if (isRecent(lastUpdatedAt, now, thresholds.freshMinutes)) return 'fresh'
  if (isRecent(lastUpdatedAt, now, thresholds.agingHours * 60)) return 'aging'
  return 'outdated'
}

/** "Updated 1 min ago", "Update aging · 23 hr ago", "Outdated · 14 days ago", "No recent reports". */
export function freshnessText(lastUpdatedAt: string | null, now = Date.now(), long = false): string {
  const status = freshnessStatus(lastUpdatedAt, now)
  if (status === 'none' || !lastUpdatedAt) return 'No recent reports'
  const ago = formatTimeAgo(lastUpdatedAt, now, long)
  const sep = long ? ', ' : ' · '
  if (status === 'fresh') return `Updated ${ago}`
  if (status === 'aging') return `Update aging${sep}${ago}`
  return `Outdated${sep}${ago}`
}

export type CrowdTone = 'low' | 'moderate' | 'high'

/** Crowd wording from the Figma check-in chips. Noise keeps its own labels, so the two never share a word. */
export const CROWD_TONE_LABELS: Record<CrowdTone, string> = {
  low: 'Nearly empty',
  moderate: 'Some seats',
  high: 'Busy',
}

/** Empty/Quiet are low, Moderate is moderate, Busy/Packed are high (same groups as PostReview in posts.ts). */
export function crowdTone(crowdLevelId: number): CrowdTone {
  if (crowdLevelId <= 2) return 'low'
  if (crowdLevelId === 3) return 'moderate'
  return 'high'
}

/** "Nearly empty", "Some seats" or "Busy" for a crowd_level_id. */
export function crowdLabel(crowdLevelId: number): string {
  return CROWD_TONE_LABELS[crowdTone(crowdLevelId)]
}
