import React, { createContext, ReactNode, useCallback, useContext, useMemo, useRef, useState } from 'react'
import {
  CheckInPhoto,
  compressPhoto,
  Crowding,
  Noise,
  PostedCheckIn,
  SpotSummary,
  submitCheckIn,
} from '../lib/checkIn'
import { addPhotos as mergePhotos } from '../lib/checkInPhotos'

/**
 * Answers for the check-in in progress: photos → details → done.
 *
 * Each step is its own screen in the tab's stack (see src/navigation/CheckInRoutes.tsx), so
 * the answers live here instead. Going back a step, changing the photos, switching tabs, or a
 * failed upload never loses what the user entered. Only startAt() and reset() clear them.
 */
interface CheckInContextValue {
  spot: SpotSummary | null
  photos: CheckInPhoto[]
  crowding: Crowding | null
  noise: Noise | null
  outlets: boolean
  note: string
  /** Hide your name from everyone but your friends. */
  anonymous: boolean
  /** True once the user has entered anything worth confirming before discarding. */
  hasAnswers: boolean

  submitting: boolean
  /** Upload progress, 0 to 1. */
  progress: number
  submitError: string | null
  /** Set once the check-in is posted. */
  posted: PostedCheckIn | null

  /** Starts a fresh check-in at this spot, e.g. when opened from Spot Detail. */
  startAt: (spot: SpotSummary) => void
  /** Adds photos, skipping duplicates and any past MAX_CHECK_IN_PHOTOS. */
  addPhotos: (photos: CheckInPhoto[]) => void
  removePhoto: (uri: string) => void
  setCrowding: (crowding: Crowding | null) => void
  setNoise: (noise: Noise | null) => void
  setOutlets: (outlets: boolean) => void
  setNote: (note: string) => void
  setAnonymous: (anonymous: boolean) => void
  /** Posts the check-in. Resolves true when it was posted. */
  submit: () => Promise<boolean>
  /** Clears everything, ready for the next check-in. */
  reset: () => void
}

const CheckInContext = createContext<CheckInContextValue | undefined>(undefined)

export function CheckInProvider({ children }: { children: ReactNode }) {
  const [spot, setSpot] = useState<SpotSummary | null>(null)
  const [photos, setPhotos] = useState<CheckInPhoto[]>([])
  const [crowding, setCrowding] = useState<Crowding | null>(null)
  const [noise, setNoise] = useState<Noise | null>(null)
  const [outlets, setOutlets] = useState(false)
  const [note, setNote] = useState('')
  const [anonymous, setAnonymous] = useState(false)

  const [submitting, setSubmitting] = useState(false)
  const [progress, setProgress] = useState(0)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [posted, setPosted] = useState<PostedCheckIn | null>(null)

  // Compressed copies by original uri, so a retry doesn't redo them.
  const compressed = useRef(new Map<string, CheckInPhoto>())

  const reset = useCallback(() => {
    setSpot(null)
    setPhotos([])
    setCrowding(null)
    setNoise(null)
    setOutlets(false)
    setNote('')
    setAnonymous(false)
    setSubmitting(false)
    setProgress(0)
    setSubmitError(null)
    setPosted(null)
    compressed.current.clear()
  }, [])

  const startAt = useCallback(
    (next: SpotSummary) => {
      reset()
      setSpot(next)
    },
    [reset]
  )

  const addPhotos = useCallback((added: CheckInPhoto[]) => {
    setPhotos((current) => mergePhotos(current, added))
    setSubmitError(null)
  }, [])

  const removePhoto = useCallback((uri: string) => {
    setPhotos((current) => current.filter((p) => p.uri !== uri))
  }, [])

  const compress = async (photo: CheckInPhoto) => {
    let done = compressed.current.get(photo.uri)
    if (!done) compressed.current.set(photo.uri, (done = await compressPhoto(photo)))
    return done
  }

  const submit = useCallback(async () => {
    if (!spot || photos.length === 0 || !crowding || !noise || submitting) return false
    setSubmitting(true)
    setSubmitError(null)
    setProgress(0)
    try {
      // One at a time: compressing several full-size photos at once can run out of memory on
      // older phones. Each result is cached, so a retry only compresses photos it hasn't yet.
      const ready: CheckInPhoto[] = []
      for (const photo of photos) ready.push(await compress(photo))

      const result = await submitCheckIn(
        {
          location: spot,
          photos: ready,
          crowding,
          noise,
          outlets,
          note: note.trim(),
          anonymous,
          appliesAt: new Date().toISOString(),
        },
        setProgress
      )
      setPosted(result)
      return true
    } catch (e: any) {
      // Everything the user entered stays in state, so they can just retry.
      setSubmitError(e?.message ?? 'Something went wrong.')
      return false
    } finally {
      setSubmitting(false)
    }
  }, [spot, photos, crowding, noise, outlets, note, anonymous, submitting])

  const value = useMemo<CheckInContextValue>(
    () => ({
      spot,
      photos,
      crowding,
      noise,
      outlets,
      note,
      anonymous,
      hasAnswers: photos.length > 0 || crowding !== null || noise !== null || note.length > 0,
      submitting,
      progress,
      submitError,
      posted,
      startAt,
      addPhotos,
      removePhoto,
      setCrowding,
      setNoise,
      setOutlets,
      setNote,
      setAnonymous,
      submit,
      reset,
    }),
    [spot, photos, crowding, noise, outlets, note, anonymous, submitting, progress, submitError, posted, startAt, addPhotos, removePhoto, submit, reset]
  )

  return <CheckInContext.Provider value={value}>{children}</CheckInContext.Provider>
}

export function useCheckIn() {
  const value = useContext(CheckInContext)
  if (!value) throw new Error('useCheckIn must be used inside <CheckInProvider>')
  return value
}
