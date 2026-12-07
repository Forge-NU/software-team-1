import { assertEquals } from 'jsr:@std/assert@1'
import { assertPgError, type Db, type Fixture, OTHER_STUDENT, seed, STUDENT, withDb } from './db.ts'

const CHECK = '23514'
const INSUFFICIENT_PRIVILEGE = '42501' // missing grant or RLS violation

const MY_AVATAR = `${STUDENT}/me.jpg`

/** Sets the avatar as the user themself, the same update setAvatar() sends. */
const setAvatar = (db: Db, actor: string, userId: string, path: string | null) =>
  db.as(actor).query<{ avatar_path: string | null }>(
    'update public.users set avatar_path = $1 where user_id = $2 returning avatar_path',
    [path, userId],
  )

/** One post with one photo by the user, as the owner. */
async function addPost(db: Db, fixture: Fixture, userId: string): Promise<void> {
  const [{ post_id }] = await db.query<{ post_id: number }>(
    `insert into public.post (user_id, location_id, crowd_level_id) values ($1, $2, 2) returning post_id`,
    [userId, fixture.locationId],
  )
  await db.query('insert into public.post_photo (post_id, storage_path) values ($1, $2)', [
    post_id,
    `${userId}/post.jpg`,
  ])
}

Deno.test('profile pictures', async (t) => {
  await t.step('a new user has no avatar', () =>
    withDb(async (db) => {
      await seed(db)
      const rows = await db.as(STUDENT).query('select avatar_path from public.users where user_id = $1', [STUDENT])
      assertEquals(rows, [{ avatar_path: null }])
    }))

  await t.step('users can set and clear their own avatar', () =>
    withDb(async (db) => {
      await seed(db)
      assertEquals(await setAvatar(db, STUDENT, STUDENT, MY_AVATAR), [{ avatar_path: MY_AVATAR }])
      assertEquals(await setAvatar(db, STUDENT, STUDENT, null), [{ avatar_path: null }])
    }))

  await t.step("other signed-in users can read an avatar, signed-out users can't", () =>
    withDb(async (db) => {
      await seed(db)
      await setAvatar(db, STUDENT, STUDENT, MY_AVATAR)
      const rows = await db.as(OTHER_STUDENT).query('select avatar_path from public.users where user_id = $1', [
        STUDENT,
      ])
      assertEquals(rows, [{ avatar_path: MY_AVATAR }])
      await assertPgError(db.as(null).query('select avatar_path from public.users'), INSUFFICIENT_PRIVILEGE)
    }))

  await t.step("the avatar must be in the user's own folder", () =>
    withDb(async (db) => {
      await seed(db)
      await assertPgError(setAvatar(db, STUDENT, STUDENT, `${OTHER_STUDENT}/them.jpg`), CHECK)
      await assertPgError(setAvatar(db, STUDENT, STUDENT, 'me.jpg'), CHECK)
    }))

  await t.step("users cannot change another user's avatar", () =>
    withDb(async (db) => {
      await seed(db)
      assertEquals(await setAvatar(db, STUDENT, OTHER_STUDENT, `${OTHER_STUDENT}/x.jpg`), [])
      const rows = await db.query('select avatar_path from public.users where user_id = $1', [OTHER_STUDENT])
      assertEquals(rows, [{ avatar_path: null }])
    }))

  await t.step('the avatars bucket is public, small, and images only', () =>
    withDb(async (db) => {
      const rows = await db.query(
        `select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'avatars'`,
      )
      assertEquals(rows, [
        { public: true, file_size_limit: 2097152, allowed_mime_types: ['image/jpeg', 'image/png', 'image/webp'] },
      ])
    }))

  await t.step('users upload, see and delete avatars only in their own folder', () =>
    withDb(async (db) => {
      await seed(db)
      const upload = (actor: string, path: string) =>
        db.as(actor).query(`insert into storage.objects (bucket_id, name) values ('avatars', $1)`, [path])

      await upload(STUDENT, MY_AVATAR)
      await assertPgError(upload(STUDENT, `${OTHER_STUDENT}/me.jpg`), INSUFFICIENT_PRIVILEGE)
      await upload(OTHER_STUDENT, `${OTHER_STUDENT}/them.jpg`)

      const mine = await db.as(STUDENT).query(`select name from storage.objects where bucket_id = 'avatars'`)
      assertEquals(mine, [{ name: MY_AVATAR }])

      const deleteAvatar = (path: string) =>
        db.as(STUDENT).query(`delete from storage.objects where bucket_id = 'avatars' and name = $1 returning name`, [
          path,
        ])
      assertEquals(await deleteAvatar(`${OTHER_STUDENT}/them.jpg`), [])
      assertEquals(await deleteAvatar(MY_AVATAR), [{ name: MY_AVATAR }])
    }))

  await t.step('the feed and spot posts include the author avatar', () =>
    withDb(async (db) => {
      const fixture = await seed(db)
      await setAvatar(db, STUDENT, STUDENT, MY_AVATAR)
      await addPost(db, fixture, STUDENT)
      await addPost(db, fixture, OTHER_STUDENT)

      const feed = await db.as(OTHER_STUDENT).query(
        'select user_id, author_avatar_path from public.get_campus_feed() order by user_id',
      )
      assertEquals(feed, [
        { user_id: STUDENT, author_avatar_path: MY_AVATAR },
        { user_id: OTHER_STUDENT, author_avatar_path: null },
      ])

      const spot = await db.as(OTHER_STUDENT).query(
        'select user_id, author_avatar_path from public.get_location_posts($1) order by user_id',
        [fixture.locationId],
      )
      assertEquals(spot, feed)
    }))

  await t.step('search, profiles, friends and requests include the avatar', () =>
    withDb(async (db) => {
      await seed(db)
      await setAvatar(db, STUDENT, STUDENT, MY_AVATAR)

      const found = await db.as(OTHER_STUDENT).query('select user_id, avatar_path from public.search_users($1)', [
        'Sam',
      ])
      assertEquals(found, [{ user_id: STUDENT, avatar_path: MY_AVATAR }])

      const profile = await db.as(OTHER_STUDENT).query('select avatar_path from public.get_user_profile($1)', [
        STUDENT,
      ])
      assertEquals(profile, [{ avatar_path: MY_AVATAR }])

      // STUDENT added OTHER_STUDENT: a request until it's added back
      await db.query('insert into public.follow (follower_id, following_id) values ($1, $2)', [STUDENT, OTHER_STUDENT])
      const requests = await db.as(OTHER_STUDENT).query('select user_id, avatar_path from public.get_friend_requests()')
      assertEquals(requests, [{ user_id: STUDENT, avatar_path: MY_AVATAR }])

      await db.query('insert into public.follow (follower_id, following_id) values ($1, $2)', [OTHER_STUDENT, STUDENT])
      const friends = await db.as(OTHER_STUDENT).query('select user_id, avatar_path from public.get_friends($1)', [
        OTHER_STUDENT,
      ])
      assertEquals(friends, [{ user_id: STUDENT, avatar_path: MY_AVATAR }])
    }))
})
