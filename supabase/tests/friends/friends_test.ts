import { assertEquals } from 'jsr:@std/assert@1'
import { ADMIN, assertPgError, type Db, OTHER_STUDENT, seed, STUDENT, withDb } from '../database/db.ts'

const INSUFFICIENT_PRIVILEGE = '42501' // missing grant or RLS violation

const MAYA = '00000000-0000-0000-0000-0000000000d1'
const MAX = '00000000-0000-0000-0000-0000000000d2'
const PERCENT = '00000000-0000-0000-0000-0000000000d3'

/** seed() plus a few named students to search for. */
async function seedPeople(db: Db) {
  const fixture = await seed(db)
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data) values
       ($1, 'maya@northeastern.edu', '{"name": "Maya Patel"}'),
       ($2, 'max@northeastern.edu', '{"name": "Tomas Max"}'),
       ($3, 'pct@northeastern.edu', '{"name": "100% Studious"}')`,
    [MAYA, MAX, PERCENT],
  )
  return fixture
}

// Same statements addFriend() and removeFriend() send.
const add = (db: Db, actor: string, other: string) =>
  db.as(actor).query(
    `insert into public.follow (follower_id, following_id) values ($1, $2)
     on conflict (follower_id, following_id) do nothing`,
    [actor, other],
  )

const remove = (db: Db, actor: string, other: string) =>
  db.as(actor).query(
    `delete from public.follow
     where (follower_id = $1 and following_id = $2) or (follower_id = $2 and following_id = $1)`,
    [actor, other],
  )

const status = async (db: Db, actor: string, other: string) =>
  (await db.as(actor).query<{ s: string }>('select public.friend_status($1) as s', [other]))[0].s

const friendCount = async (db: Db, actor: string, userId: string) =>
  (await db.as(actor).query<{ n: number }>('select public.friend_count($1) as n', [userId]))[0].n

const followRows = async (db: Db) =>
  Number((await db.query<{ n: number }>('select count(*)::int as n from public.follow'))[0].n)

const search = async (db: Db, actor: string, query: string) =>
  await db.as(actor).query<{ user_id: string; name: string; status: string }>(
    'select * from public.search_users($1)',
    [query],
  )

Deno.test('friends', async (t) => {
  await t.step('add, accept and unfriend move through every status', () =>
    withDb(async (db) => {
      await seedPeople(db)
      assertEquals(await status(db, STUDENT, MAYA), 'none')
      assertEquals(await status(db, STUDENT, STUDENT), 'self')

      await add(db, STUDENT, MAYA)
      assertEquals(await status(db, STUDENT, MAYA), 'requested')
      assertEquals(await status(db, MAYA, STUDENT), 'incoming')

      // Accepting is adding back
      await add(db, MAYA, STUDENT)
      assertEquals(await status(db, STUDENT, MAYA), 'friends')
      assertEquals(await status(db, MAYA, STUDENT), 'friends')

      // Unfriending removes both rows, so it can't leave a request behind
      await remove(db, STUDENT, MAYA)
      assertEquals(await status(db, MAYA, STUDENT), 'none')
      assertEquals(await followRows(db), 0)
    }))

  await t.step('declining and cancelling a request remove it', () =>
    withDb(async (db) => {
      await seedPeople(db)
      await add(db, STUDENT, MAYA)
      await remove(db, MAYA, STUDENT) // decline
      assertEquals(await status(db, STUDENT, MAYA), 'none')

      await add(db, STUDENT, MAYA)
      await remove(db, STUDENT, MAYA) // cancel
      assertEquals(await status(db, MAYA, STUDENT), 'none')
      assertEquals(await followRows(db), 0)
    }))

  await t.step('adding twice does not error or duplicate', () =>
    withDb(async (db) => {
      await seedPeople(db)
      await add(db, STUDENT, MAYA)
      await add(db, STUDENT, MAYA)
      assertEquals(await followRows(db), 1)
    }))

  await t.step('friend_count counts mutual adds once and ignores one-way adds', () =>
    withDb(async (db) => {
      await seedPeople(db)
      await add(db, STUDENT, MAYA)
      await add(db, MAYA, STUDENT)
      await add(db, STUDENT, MAX) // pending
      await add(db, OTHER_STUDENT, STUDENT) // incoming
      assertEquals(await friendCount(db, MAYA, STUDENT), 1)
      assertEquals(await friendCount(db, STUDENT, MAYA), 1)
      assertEquals(await friendCount(db, STUDENT, MAX), 0)
    }))

  await t.step('profile, friends and requests reflect the caller', () =>
    withDb(async (db) => {
      const { locationId } = await seedPeople(db)
      await db.query(`insert into public.post (user_id, location_id, crowd_level_id) values ($1, $2, 2)`, [
        MAYA,
        locationId,
      ])
      await add(db, STUDENT, MAYA)
      await add(db, MAYA, STUDENT)
      await add(db, MAX, STUDENT)

      const [profile] = await db.as(STUDENT).query<Record<string, unknown>>(
        'select name, friend_count, update_count, status from public.get_user_profile($1)',
        [MAYA],
      )
      assertEquals(profile, { name: 'Maya Patel', friend_count: 1, update_count: 1, status: 'friends' })

      const friends = await db.as(STUDENT).query('select user_id, status from public.get_friends($1)', [STUDENT])
      assertEquals(friends, [{ user_id: MAYA, status: 'friends' }])

      const requests = await db.as(STUDENT).query('select user_id, status from public.get_friend_requests()')
      assertEquals(requests, [{ user_id: MAX, status: 'incoming' }])
      // Someone else's requests are not the caller's
      assertEquals(await db.as(MAYA).query('select * from public.get_friend_requests()'), [])

      const checkIns = await db.as(STUDENT).query<{ location_id: number }>(
        'select location_id from public.get_user_check_ins($1)',
        [MAYA],
      )
      assertEquals(checkIns.map((c) => Number(c.location_id)), [locationId])
    }))

  await t.step('search matches names, prefixes first, and never includes the caller', () =>
    withDb(async (db) => {
      await seedPeople(db)
      await add(db, STUDENT, MAYA)
      const results = await search(db, STUDENT, 'ma')
      assertEquals(results.map((r) => r.user_id), [MAYA, MAX])
      assertEquals(results[0].status, 'requested')

      assertEquals((await search(db, MAYA, 'maya')).length, 0)
      assertEquals((await search(db, STUDENT, 'student')).map((r) => r.user_id), [OTHER_STUDENT])
    }))

  await t.step('search treats wildcards literally and ignores very short queries', () =>
    withDb(async (db) => {
      await seedPeople(db)
      assertEquals((await search(db, STUDENT, '0%')).map((r) => r.user_id), [PERCENT])
      assertEquals(await search(db, STUDENT, '%%'), [])
      assertEquals(await search(db, STUDENT, 'm'), [])
      assertEquals(await search(db, STUDENT, '   '), [])
    }))

  await t.step('RLS: users cannot add on behalf of someone else', () =>
    withDb(async (db) => {
      await seedPeople(db)
      await assertPgError(
        db.as(OTHER_STUDENT).query('insert into public.follow (follower_id, following_id) values ($1, $2)', [
          STUDENT,
          MAYA,
        ]),
        INSUFFICIENT_PRIVILEGE,
      )
      assertEquals(await followRows(db), 0)
    }))

  await t.step('RLS: users cannot remove adds between other people', () =>
    withDb(async (db) => {
      await seedPeople(db)
      await add(db, STUDENT, MAYA)
      await add(db, MAYA, STUDENT)
      const deleted = await db.as(OTHER_STUDENT).query('delete from public.follow returning 1')
      assertEquals(deleted, [])
      assertEquals(await followRows(db), 2)
    }))

  await t.step('users cannot add themselves', () =>
    withDb(async (db) => {
      await seedPeople(db)
      await assertPgError(add(db, STUDENT, STUDENT), '23514')
    }))

  await t.step('signed-out callers cannot use the friends functions', () =>
    withDb(async (db) => {
      await seedPeople(db)
      for (const sql of [
        `select public.search_users('maya')`,
        `select * from public.get_user_profile('${MAYA}')`,
        `select * from public.get_friends('${MAYA}')`,
        'select * from public.get_friend_requests()',
        `select * from public.get_user_check_ins('${MAYA}')`,
        `select public.friend_count('${MAYA}')`,
      ]) {
        await assertPgError(db.as(null).query(sql), INSUFFICIENT_PRIVILEGE)
      }
    }))

  await t.step('deleting a user removes their adds', () =>
    withDb(async (db) => {
      await seedPeople(db)
      await add(db, STUDENT, MAYA)
      await add(db, ADMIN, STUDENT)
      await db.query('delete from auth.users where id = $1', [STUDENT])
      assertEquals(await followRows(db), 0)
    }))
})
