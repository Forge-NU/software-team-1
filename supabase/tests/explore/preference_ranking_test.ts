import { assertEquals } from 'jsr:@std/assert@1'
import {
  AMENITY_PREFERENCE_BOOST,
  type LocationRow,
  NOISE_PREFERENCE_BOOST,
  type PostRow,
  preferenceBoost,
  rankSpots,
} from '../../../src/lib/exploreRanking.ts'

const NOW = new Date('2026-12-01T12:00:00Z')
const ORIGIN = { latitude: 42.3398, longitude: -71.0892 }
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000).toISOString()

const post = (noise: number | null, crowd = 3): PostRow => ({
  created_at: minutesAgo(10),
  crowd_level_id: crowd,
  noise_level_id: noise,
  crowd_level: { label: `crowd ${crowd}` },
  noise_level: noise == null ? null : { label: `noise ${noise}` },
  post_photo: [],
})

// Same distance and same crowd, so without preferences they tie and sort by id.
const spot = (id: number, opts: { noise?: number | null; outlets?: number; quietPolicy?: boolean } = {}): LocationRow => ({
  location_id: id,
  name: `Spot ${id}`,
  location_type: 'library',
  campus: null,
  price_range_id: null,
  latitude: ORIGIN.latitude + 0.001,
  longitude: ORIGIN.longitude,
  address: null,
  area: opts.quietPolicy ? [{ noise_policy: 'Quiet floor' }] : [],
  seating_area: opts.outlets == null ? [] : [{ seat_type: 'table', capacity_id: 1, outlet_level_id: opts.outlets }],
  post: opts.noise === undefined ? [] : [post(opts.noise)],
})

const rank = (rows: LocationRow[], preferences?: Parameters<typeof rankSpots>[1]['preferences']) =>
  rankSpots(rows, { ...ORIGIN, radiusMeters: 2000, sort: 'best', now: NOW, preferences }).map((s) => s.location_id)

const QUIET = 2
const LOUD = 4

Deno.test('preference ranking', async (t) => {
  // A quiet spot and a loud spot, otherwise identical.
  const rows = [spot(1, { noise: LOUD }), spot(2, { noise: QUIET })]

  await t.step('two users with different preferences see a different order', () => {
    assertEquals(rank(rows, { preferredNoise: QUIET, preferredAmenities: [] }), [2, 1])
    assertEquals(rank(rows, { preferredNoise: LOUD, preferredAmenities: [] }), [1, 2])
  })

  await t.step('no preferences gives the same order and scores as before', () => {
    const none = rankSpots(rows, { ...ORIGIN, radiusMeters: 2000, sort: 'best', now: NOW })
    const empty = rankSpots(rows, {
      ...ORIGIN, radiusMeters: 2000, sort: 'best', now: NOW,
      preferences: { preferredNoise: null, preferredAmenities: [] },
    })
    assertEquals(none.map((s) => [s.location_id, s.score]), empty.map((s) => [s.location_id, s.score]))
    assertEquals(none.map((s) => s.location_id), [1, 2])
  })

  await t.step('preferences never hide a spot', () => {
    const many = [spot(1, { noise: LOUD }), spot(2, { noise: QUIET }), spot(3), spot(4, { outlets: 0 })]
    const ranked = rank(many, { preferredNoise: QUIET, preferredAmenities: ['outlets', 'wifi'] })
    assertEquals(ranked.sort(), [1, 2, 3, 4])
  })

  await t.step('preferred outlets boost spots known to have them', () => {
    const withOutlets = [spot(1, { outlets: 0 }), spot(2, { outlets: 3 })]
    assertEquals(rank(withOutlets, { preferredNoise: null, preferredAmenities: ['outlets'] }), [2, 1])
  })

  await t.step('unknown amenity data neither boosts nor penalizes', () => {
    const row = spot(1, { outlets: 3 })
    // Wi-Fi, whiteboards and food have no data yet.
    assertEquals(preferenceBoost(row, null, { preferredNoise: null, preferredAmenities: ['wifi', 'whiteboards', 'food_drinks'] }), 0)
    // A spot with no seating data isn't penalized for outlets either.
    assertEquals(preferenceBoost(spot(2), null, { preferredNoise: null, preferredAmenities: ['outlets'] }), 0)
  })

  await t.step('noise: full boost on a match, half one level off, nothing otherwise or when unknown', () => {
    const prefs = { preferredNoise: QUIET, preferredAmenities: [] }
    const row = spot(1)
    assertEquals(preferenceBoost(row, QUIET, prefs), NOISE_PREFERENCE_BOOST)
    assertEquals(preferenceBoost(row, 3, prefs), NOISE_PREFERENCE_BOOST / 2)
    assertEquals(preferenceBoost(row, 5, prefs), 0)
    assertEquals(preferenceBoost(row, null, prefs), 0)
  })

  await t.step('with no noise report, a quiet noise policy counts as quiet', () => {
    const prefs = { preferredNoise: QUIET, preferredAmenities: [] }
    assertEquals(preferenceBoost(spot(1, { quietPolicy: true }), null, prefs), NOISE_PREFERENCE_BOOST)
  })

  await t.step('boosts add up and are never negative', () => {
    const row = spot(1, { outlets: 3 })
    const both = preferenceBoost(row, QUIET, { preferredNoise: QUIET, preferredAmenities: ['outlets'] })
    assertEquals(both, NOISE_PREFERENCE_BOOST + AMENITY_PREFERENCE_BOOST)
  })

  await t.step("'distance' sort ignores preferences", () => {
    const near = { ...spot(1, { noise: LOUD }), latitude: ORIGIN.latitude + 0.0005 }
    const far = { ...spot(2, { noise: QUIET }), latitude: ORIGIN.latitude + 0.005 }
    const ranked = rankSpots([far, near], {
      ...ORIGIN, radiusMeters: 2000, sort: 'distance', now: NOW,
      preferences: { preferredNoise: QUIET, preferredAmenities: [] },
    }).map((s) => s.location_id)
    assertEquals(ranked, [1, 2])
  })
})
