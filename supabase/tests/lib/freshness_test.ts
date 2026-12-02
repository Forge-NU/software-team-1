import { assertEquals } from 'jsr:@std/assert@1'
import { FRESHNESS_THRESHOLDS, freshnessStatus, freshnessText } from '../../../src/lib/spotFormat.ts'

const NOW = new Date('2026-11-10T12:00:00Z').getTime()
const minutesAgo = (m: number) => new Date(NOW - m * 60_000).toISOString()

Deno.test('freshnessStatus', async (t) => {
  await t.step('no report at all is none', () => {
    assertEquals(freshnessStatus(null, NOW), 'none')
  })

  await t.step('fresh until freshMinutes, then aging', () => {
    assertEquals(freshnessStatus(minutesAgo(1), NOW), 'fresh')
    assertEquals(freshnessStatus(minutesAgo(FRESHNESS_THRESHOLDS.freshMinutes - 1), NOW), 'fresh')
    assertEquals(freshnessStatus(minutesAgo(FRESHNESS_THRESHOLDS.freshMinutes), NOW), 'aging')
    assertEquals(freshnessStatus(minutesAgo(60), NOW), 'aging')
  })

  await t.step('aging until agingHours, then outdated', () => {
    const limit = FRESHNESS_THRESHOLDS.agingHours * 60
    assertEquals(freshnessStatus(minutesAgo(limit - 1), NOW), 'aging')
    assertEquals(freshnessStatus(minutesAgo(limit), NOW), 'outdated')
    assertEquals(freshnessStatus(minutesAgo(14 * 24 * 60), NOW), 'outdated')
  })

  await t.step('thresholds can be overridden', () => {
    const strict = { freshMinutes: 5, agingHours: 1 }
    assertEquals(freshnessStatus(minutesAgo(10), NOW, strict), 'aging')
    assertEquals(freshnessStatus(minutesAgo(90), NOW, strict), 'outdated')
  })
})

Deno.test('freshnessText', async (t) => {
  await t.step('card wording for each status', () => {
    assertEquals(freshnessText(minutesAgo(1), NOW), 'Updated 1 min ago')
    assertEquals(freshnessText(minutesAgo(23 * 60), NOW), 'Update aging · 23 hr ago')
    assertEquals(freshnessText(minutesAgo(14 * 24 * 60), NOW), 'Outdated · 14 days ago')
    assertEquals(freshnessText(null, NOW), 'No recent reports')
  })

  await t.step('screen-reader wording spells units out and drops the dot', () => {
    assertEquals(freshnessText(minutesAgo(23 * 60), NOW, true), 'Update aging, 23 hours ago')
  })
})
