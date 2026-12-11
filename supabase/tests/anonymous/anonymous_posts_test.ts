import { assertEquals } from 'jsr:@std/assert@1'
import { type Db, OTHER_STUDENT, seed, STUDENT, withDb } from '../database/db.ts'

// STUDENT posts anonymously. OTHER_STUDENT is a stranger until both have added each other.

interface Row {
  post_id: number
  user_id: string | null
  author_name: string | null
  author_avatar_path: string | null
  is_anonymous: boolean
}

async function addAnonymousPost(db: Db, locationId: number): Promise<number> {
  const [{ post_id }] = await db.query<{ post_id: number }>(
    `insert into public.post (user_id, location_id, crowd_level_id, is_anonymous)
     values ($1, $2, 2, true) returning post_id`,
    [STUDENT, locationId],
  )
  await db.query(
    'insert into public.post_photo (post_id, storage_path) values ($1, $2)',
    [post_id, `${STUDENT}/anon.jpg`],
  )
  return Number(post_id)
}

async function befriend(db: Db) {
  await db.query('insert into public.follow (follower_id, following_id) values ($1, $2), ($2, $1)', [
    STUDENT,
    OTHER_STUDENT,
  ])
}

Deno.test('anonymous posts', async (t) => {
  await t.step('feed and spot list hide the author from strangers', () =>
    withDb(async (db) => {
      const { locationId } = await seed(db)
      const postId = await addAnonymousPost(db, locationId)

      const feed = await db.as(OTHER_STUDENT).query<Row>('select * from public.get_campus_feed()')
      const spot = await db.as(OTHER_STUDENT).query<Row>('select * from public.get_location_posts($1)', [locationId])
      for (const rows of [feed, spot]) {
        assertEquals(rows.length, 1)
        assertEquals(Number(rows[0].post_id), postId)
        assertEquals([rows[0].user_id, rows[0].author_name, rows[0].author_avatar_path], [null, null, null])
        assertEquals(rows[0].is_anonymous, true)
      }
    }))

  await t.step('friends and the author still see the name', () =>
    withDb(async (db) => {
      const { locationId } = await seed(db)
      await addAnonymousPost(db, locationId)
      await befriend(db)

      for (const actor of [OTHER_STUDENT, STUDENT]) {
        const [row] = await db.as(actor).query<Row>('select * from public.get_campus_feed()')
        assertEquals(row.user_id, STUDENT)
        assertEquals(row.author_name, 'Sam Student')
        assertEquals(row.is_anonymous, true)
      }
    }))

  await t.step('a stranger cannot find it through the author filter, profile, or check-ins', () =>
    withDb(async (db) => {
      const { locationId } = await seed(db)
      await addAnonymousPost(db, locationId)
      const other = db.as(OTHER_STUDENT)

      const byAuthor = await other.query<Row>('select * from public.get_campus_feed(null, null, 20, false, false, $1)', [STUDENT])
      assertEquals(byAuthor.length, 0)
      const [profile] = await other.query<{ update_count: number }>('select * from public.get_user_profile($1)', [STUDENT])
      assertEquals(Number(profile.update_count), 0)
      assertEquals((await other.query('select * from public.get_user_check_ins($1)', [STUDENT])).length, 0)

      await befriend(db)
      assertEquals((await other.query('select * from public.get_user_check_ins($1)', [STUDENT])).length, 1)
    }))

  await t.step('recent photos hide the author from strangers', () =>
    withDb(async (db) => {
      const { locationId } = await seed(db)
      await addAnonymousPost(db, locationId)
      const [photo] = await db.as(OTHER_STUDENT).query<{ author_name: string | null }>(
        'select * from public.get_recent_photos($1)',
        [locationId],
      )
      assertEquals(photo.author_name, null)
    }))
})
