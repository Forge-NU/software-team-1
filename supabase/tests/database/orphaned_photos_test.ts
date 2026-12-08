import { assertEquals } from 'jsr:@std/assert@1'
import { assertPgError, type Db, seed, STUDENT, withDb } from './db.ts'

const INSUFFICIENT_PRIVILEGE = '42501'
const INVALID_PARAMETER = '22023'

/** Puts a file in storage, uploaded `hoursAgo` hours ago. */
const upload = (db: Db, bucket: string, path: string, hoursAgo: number) =>
  db.query(
    `insert into storage.objects (bucket_id, name, created_at) values ($1, $2, now() - make_interval(hours => $3))`,
    [bucket, path, hoursAgo],
  )

/** A post at the location with one photo row pointing at `path`, and optionally its thumbnail. */
async function postWithPhoto(db: Db, locationId: number, path: string, thumbnailPath: string | null = null) {
  const [{ post_id }] = await db.query<{ post_id: number }>(
    `insert into public.post (user_id, location_id, crowd_level_id) values ($1, $2, 1) returning post_id`,
    [STUDENT, locationId],
  )
  await db.query(`insert into public.post_photo (post_id, storage_path, thumbnail_path) values ($1, $2, $3)`, [
    post_id,
    path,
    thumbnailPath,
  ])
  return post_id
}

const orphans = async (db: Db) =>
  (await db.query<{ bucket_id: string; name: string }>(`select bucket_id, name from public.orphaned_photos()`))
    .map((row) => `${row.bucket_id}/${row.name}`)

Deno.test('orphaned_photos', async (t) => {
  await t.step('returns old files with no photo row, and nothing else', () =>
    withDb(async (db) => {
      const { locationId } = await seed(db)
      await upload(db, 'post-photos', `${STUDENT}/used.jpg`, 48)
      await postWithPhoto(db, locationId, `${STUDENT}/used.jpg`)
      await upload(db, 'post-photos', `${STUDENT}/orphan.jpg`, 48)

      assertEquals(await orphans(db), [`post-photos/${STUDENT}/orphan.jpg`])
    }))

  await t.step("never returns a photo's thumbnail while its row exists (B-23)", () =>
    withDb(async (db) => {
      const { locationId } = await seed(db)
      await upload(db, 'post-photos', `${STUDENT}/used.jpg`, 48)
      await upload(db, 'post-photos', `${STUDENT}/used-thumb.jpg`, 48)
      await postWithPhoto(db, locationId, `${STUDENT}/used.jpg`, `${STUDENT}/used-thumb.jpg`)

      assertEquals(await orphans(db), [])
    }))

  await t.step("returns a deleted post's photo and thumbnail", () =>
    withDb(async (db) => {
      const { locationId } = await seed(db)
      await upload(db, 'post-photos', `${STUDENT}/gone.jpg`, 48)
      await upload(db, 'post-photos', `${STUDENT}/gone-thumb.jpg`, 47)
      const postId = await postWithPhoto(db, locationId, `${STUDENT}/gone.jpg`, `${STUDENT}/gone-thumb.jpg`)

      await db.query(`delete from public.post where post_id = $1`, [postId])
      assertEquals(await orphans(db), [`post-photos/${STUDENT}/gone.jpg`, `post-photos/${STUDENT}/gone-thumb.jpg`])
    }))

  await t.step('never returns files uploaded in the last 24 hours', () =>
    withDb(async (db) => {
      await seed(db)
      await upload(db, 'post-photos', `${STUDENT}/in-flight.jpg`, 1)
      await upload(db, 'post-photos', `${STUDENT}/almost-a-day.jpg`, 23)

      assertEquals(await orphans(db), [])
    }))

  await t.step("returns a deleted location's photos on the next run", () =>
    withDb(async (db) => {
      const { locationId } = await seed(db)
      await upload(db, 'post-photos', `${STUDENT}/snell.jpg`, 48)
      await postWithPhoto(db, locationId, `${STUDENT}/snell.jpg`)
      assertEquals(await orphans(db), [])

      await db.query(`delete from public.location where location_id = $1`, [locationId])
      assertEquals(await orphans(db), [`post-photos/${STUDENT}/snell.jpg`])
    }))

  await t.step('ignores files outside post-photos', () =>
    withDb(async (db) => {
      await seed(db)
      // Leftovers in the retired review-photos bucket (B-27) are not post photos.
      await upload(db, 'review-photos', `${STUDENT}/old-review.jpg`, 48)

      assertEquals(await orphans(db), [])
    }))

  await t.step('rejects a min_age that is not positive', () =>
    withDb(async (db) => {
      for (const minAge of ['-24 hours', '0 seconds']) {
        await assertPgError(db.query(`select * from public.orphaned_photos($1::interval)`, [minAge]), INVALID_PARAMETER)
      }
      await assertPgError(db.query(`select * from public.orphaned_photos(null)`), INVALID_PARAMETER)
    }))

  await t.step('rejects a max_rows below 1', () =>
    withDb(async (db) => {
      for (const maxRows of [0, -5]) {
        await assertPgError(
          db.query(`select * from public.orphaned_photos(max_rows => $1)`, [maxRows]),
          INVALID_PARAMETER,
        )
      }
      await assertPgError(db.query(`select * from public.orphaned_photos(max_rows => null)`), INVALID_PARAMETER)
    }))

  await t.step('max_rows limits how many files come back, oldest first', () =>
    withDb(async (db) => {
      await seed(db)
      await upload(db, 'post-photos', `${STUDENT}/newer.jpg`, 30)
      await upload(db, 'post-photos', `${STUDENT}/oldest.jpg`, 72)
      const rows = await db.query<{ name: string }>(`select name from public.orphaned_photos(max_rows => 1)`)
      assertEquals(rows.map((row) => row.name), [`${STUDENT}/oldest.jpg`])
    }))

  await t.step('only the service role can call it', () =>
    withDb(async (db) => {
      await seed(db)
      await assertPgError(db.as(STUDENT).query(`select * from public.orphaned_photos()`), INSUFFICIENT_PRIVILEGE)
      await assertPgError(db.as(null).query(`select * from public.orphaned_photos()`), INSUFFICIENT_PRIVILEGE)
    }))
})
