import { assertEquals } from 'jsr:@std/assert@1'
import { addPhotos, MAX_CHECK_IN_PHOTOS, photoCount } from '../../../src/lib/checkInPhotos.ts'

const photo = (n: number) => ({ uri: `file:///photo-${n}.jpg`, width: 100, height: 75 })
const photos = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => photo(from + i))
const uris = (list: { uri: string }[]) => list.map((p) => p.uri)

Deno.test('addPhotos', async (t) => {
  await t.step('adds camera shots one at a time, in order', () => {
    let list = addPhotos([], [photo(1)])
    list = addPhotos(list, [photo(2)])
    assertEquals(uris(list), uris([photo(1), photo(2)]))
  })

  await t.step('adds several library picks at once after existing photos', () => {
    assertEquals(uris(addPhotos([photo(1)], photos(2, 5))), uris(photos(1, 5)))
  })

  await t.step('skips photos already added and duplicates within one pick', () => {
    assertEquals(uris(addPhotos([photo(1)], [photo(1), photo(2), photo(2)])), uris(photos(1, 3)))
  })

  await t.step('spots the same library photo picked again under a new uri', () => {
    const first = { uri: 'file:///copy-1.jpg', assetId: 'asset-1' }
    const again = { uri: 'file:///copy-2.jpg', assetId: 'asset-1' }
    assertEquals(addPhotos([first], [again, photo(2)]), [first, photo(2)])
  })

  await t.step(`never goes past ${MAX_CHECK_IN_PHOTOS}, keeping the earliest`, () => {
    const list = addPhotos(photos(0, 3), photos(3, 10))
    assertEquals(list.length, MAX_CHECK_IN_PHOTOS)
    assertEquals(uris(list), uris(photos(0, MAX_CHECK_IN_PHOTOS)))
    assertEquals(addPhotos(list, [photo(99)]), list)
  })

  await t.step('does not change the list it was given', () => {
    const current = [photo(1)]
    addPhotos(current, [photo(2)])
    assertEquals(current, [photo(1)])
  })
})

Deno.test('photoCount', () => {
  assertEquals(photoCount(1), '1 photo')
  assertEquals(photoCount(3), '3 photos')
})
