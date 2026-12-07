export interface CheckInPhoto {
  uri: string
  width?: number
  height?: number
  /** Library photo id. The picker copies each pick to a new uri, so this is what spots a repeat. */
  assetId?: string | null
  /** Where it came from: the preview offers "Retake" for camera shots and "Remove" for library picks. */
  source?: 'camera' | 'library'
}

/** Most photos one check-in can have. Keep in sync with the post_max_photos backend setting. */
export const MAX_CHECK_IN_PHOTOS = 5

const photoKey = (p: CheckInPhoto) => p.assetId ?? p.uri

/** Adds photos to the end, skipping ones already added and any past MAX_CHECK_IN_PHOTOS. */
export function addPhotos(current: CheckInPhoto[], added: CheckInPhoto[]): CheckInPhoto[] {
  const keys = new Set(current.map(photoKey))
  const fresh = added.filter((p) => !keys.has(photoKey(p)) && keys.add(photoKey(p)))
  return [...current, ...fresh].slice(0, MAX_CHECK_IN_PHOTOS)
}

/** "1 photo", "3 photos". */
export const photoCount = (n: number) => `${n} photo${n === 1 ? '' : 's'}`
