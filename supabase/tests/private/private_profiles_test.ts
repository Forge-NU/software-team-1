import { assertEquals } from 'jsr:@std/assert@1'
import { type Db, OTHER_STUDENT, seed, STUDENT, withDb } from '../database/db.ts'

// STUDENT has a private profile. OTHER_STUDENT is a stranger until both have added each other.

async function addPost(db: Db, locationId: number) {
  const [{ post_id }] = await db.query<{ post_id: number }>(
    `insert into public.post (user_id, location_id, crowd_level_id) values ($1, $2, 2) returning post_id`,
    [STUDENT, locationId],
  )
  await db.query('insert into public.post_photo (post_id, storage_path) values ($1, $2)', [post_id, `${STUDENT}/p.jpg`])
}

const befriend = (db: Db) =>
  db.query('insert into public.follow (follower_id, following_id) values ($1, $2), ($2, $1)', [STUDENT, OTHER_STUDENT])

const makePrivate = (db: Db) => db.query('update public.users set is_private = true where user_id = $1', [STUDENT])

interface Profile {
  name: string
  bio: string | null
  is_private: boolean
  can_view_content: boolean
  friend_count: number | null
  update_count: number | null
}

Deno.test('private profiles', async (t) => {
  await t.step('public by default: everything is visible to strangers', () =>
    withDb(async (db) => {
      const { locationId } = await seed(db)
      await addPost(db, locationId)
      const other = db.as(OTHER_STUDENT)

      const [profile] = await other.query<Profile>('select * from public.get_user_profile($1)', [STUDENT])
      assertEquals([profile.is_private, profile.can_view_content, Number(profile.update_count)], [false, true, 1])
      assertEquals((await other.query('select * from public.get_user_check_ins($1)', [STUDENT])).length, 1)
      assertEquals(
        (await other.query('select * from public.get_campus_feed(null, null, 20, false, false, $1)', [STUDENT])).length,
        1,
      )
    }))

  await t.step('strangers only get name and bio, no posts, counts or friends', () =>
    withDb(async (db) => {
      const { locationId } = await seed(db)
      await addPost(db, locationId)
      await makePrivate(db)
      const other = db.as(OTHER_STUDENT)

      const [profile] = await other.query<Profile>('select * from public.get_user_profile($1)', [STUDENT])
      assertEquals(profile.name, 'Sam Student')
      assertEquals([profile.is_private, profile.can_view_content], [true, false])
      assertEquals([profile.update_count, profile.friend_count], [null, null])
      assertEquals((await other.query('select * from public.get_user_check_ins($1)', [STUDENT])).length, 0)
      assertEquals((await other.query('select * from public.get_friends($1)', [STUDENT])).length, 0)
      assertEquals(
        (await other.query('select * from public.get_campus_feed(null, null, 20, false, false, $1)', [STUDENT])).length,
        0,
      )
    }))

  await t.step('a one-way request is not enough', () =>
    withDb(async (db) => {
      const { locationId } = await seed(db)
      await addPost(db, locationId)
      await makePrivate(db)
      await db.query('insert into public.follow (follower_id, following_id) values ($1, $2)', [OTHER_STUDENT, STUDENT])

      const [profile] = await db.as(OTHER_STUDENT).query<Profile>('select * from public.get_user_profile($1)', [STUDENT])
      assertEquals(profile.can_view_content, false)
    }))

  await t.step('friends and the owner see everything', () =>
    withDb(async (db) => {
      const { locationId } = await seed(db)
      await addPost(db, locationId)
      await makePrivate(db)
      await befriend(db)

      for (const actor of [OTHER_STUDENT, STUDENT]) {
        const as = db.as(actor)
        const [profile] = await as.query<Profile>('select * from public.get_user_profile($1)', [STUDENT])
        assertEquals([profile.can_view_content, Number(profile.update_count), Number(profile.friend_count)], [true, 1, 1])
        assertEquals((await as.query('select * from public.get_user_check_ins($1)', [STUDENT])).length, 1)
        assertEquals(
          (await as.query('select * from public.get_campus_feed(null, null, 20, false, false, $1)', [STUDENT])).length,
          1,
        )
      }
      assertEquals((await db.as(OTHER_STUDENT).query('select * from public.get_friends($1)', [STUDENT])).length, 1)
    }))

  await t.step('unfriending locks it again', () =>
    withDb(async (db) => {
      const { locationId } = await seed(db)
      await addPost(db, locationId)
      await makePrivate(db)
      await befriend(db)
      await db.query('delete from public.follow where follower_id = $1', [OTHER_STUDENT])

      const [profile] = await db.as(OTHER_STUDENT).query<Profile>('select * from public.get_user_profile($1)', [STUDENT])
      assertEquals(profile.can_view_content, false)
    }))

  await t.step('the main feed and spot pages are unchanged', () =>
    withDb(async (db) => {
      const { locationId } = await seed(db)
      await addPost(db, locationId)
      await makePrivate(db)
      const other = db.as(OTHER_STUDENT)

      assertEquals((await other.query('select * from public.get_campus_feed()')).length, 1)
      assertEquals((await other.query('select * from public.get_location_posts($1)', [locationId])).length, 1)
    }))

  await t.step('users can change only their own setting', () =>
    withDb(async (db) => {
      await seed(db)
      await db.as(STUDENT).query('update public.users set is_private = true where user_id = $1', [STUDENT])
      const [{ is_private }] = await db.query<{ is_private: boolean }>(
        'select is_private from public.users where user_id = $1',
        [STUDENT],
      )
      assertEquals(is_private, true)

      // Updating someone else's row changes nothing (row-level security hides it)
      await db.as(OTHER_STUDENT).query('update public.users set is_private = true where user_id = $1', [STUDENT.replace('b', 'a')])
      const [admin] = await db.query<{ is_private: boolean }>('select is_private from public.users where user_id = $1', [
        STUDENT.replace('b', 'a'),
      ])
      assertEquals(admin.is_private, false)
    }))
})
