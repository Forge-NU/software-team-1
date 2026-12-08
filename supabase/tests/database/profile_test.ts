import { assertEquals } from 'jsr:@std/assert@1'
import { ADMIN, assertPgError, OTHER_STUDENT, seed, STUDENT, withDb } from './db.ts'

const CHECK = '23514'
const INSUFFICIENT_PRIVILEGE = '42501'

Deno.test('profile bio', async (t) => {
  await t.step('a new user has no bio', () =>
    withDb(async (db) => {
      await seed(db)
      const rows = await db.as(STUDENT).query(`select bio from public.users where user_id = $1`, [STUDENT])
      assertEquals(rows, [{ bio: null }])
    }))

  await t.step('users can set and clear their own bio', () =>
    withDb(async (db) => {
      await seed(db)
      const set = await db.as(STUDENT).query(
        `update public.users set bio = 'Always at Snell' where user_id = $1 returning bio`,
        [STUDENT],
      )
      assertEquals(set, [{ bio: 'Always at Snell' }])
      const cleared = await db.as(STUDENT).query(
        `update public.users set bio = null where user_id = $1 returning bio`,
        [STUDENT],
      )
      assertEquals(cleared, [{ bio: null }])
    }))

  await t.step('other signed-in users can read a bio', () =>
    withDb(async (db) => {
      await seed(db)
      await db.query(`update public.users set bio = 'Always at Snell' where user_id = $1`, [STUDENT])
      const rows = await db.as(OTHER_STUDENT).query(`select bio from public.users where user_id = $1`, [STUDENT])
      assertEquals(rows, [{ bio: 'Always at Snell' }])
    }))

  await t.step("users cannot change another user's bio", () =>
    withDb(async (db) => {
      await seed(db)
      const updated = await db.as(STUDENT).query(
        `update public.users set bio = 'hacked' where user_id = $1 returning user_id`,
        [OTHER_STUDENT],
      )
      assertEquals(updated, [])
      const rows = await db.query(`select bio from public.users where user_id = $1`, [OTHER_STUDENT])
      assertEquals(rows, [{ bio: null }])
    }))

  await t.step('allows 160 characters and rejects 161', () =>
    withDb(async (db) => {
      await seed(db)
      await db.as(STUDENT).query(`update public.users set bio = $1 where user_id = $2`, ['a'.repeat(160), STUDENT])
      await assertPgError(
        db.as(STUDENT).query(`update public.users set bio = $1 where user_id = $2`, ['a'.repeat(161), STUDENT]),
        CHECK,
      )
    }))

  await t.step('signed-out users cannot read bios', () =>
    withDb(async (db) => {
      await seed(db)
      await assertPgError(db.as(null).query(`select bio from public.users`), INSUFFICIENT_PRIVILEGE)
    }))
})

Deno.test('get_my_profile_stats', async (t) => {
  const stats = `select check_in_count, upvote_total, downvote_total from public.get_my_profile_stats()`

  await t.step('a new user has no check-ins or votes', () =>
    withDb(async (db) => {
      await seed(db)
      assertEquals(await db.as(STUDENT).query(stats), [
        { check_in_count: 0, upvote_total: 0, downvote_total: 0 },
      ])
    }))

  await t.step("counts all the user's check-ins and their upvotes and downvotes separately", () =>
    withDb(async (db) => {
      const { locationId } = await seed(db)
      const post = async (userId: string) => {
        const [{ post_id }] = await db.query<{ post_id: number }>(
          `insert into public.post (user_id, location_id, crowd_level_id) values ($1, $2, 1) returning post_id`,
          [userId, locationId],
        )
        return post_id
      }
      const first = await post(STUDENT)
      const second = await post(STUDENT)
      await post(STUDENT)
      const others = await post(OTHER_STUDENT)

      await db.query(
        `insert into public.vote (post_id, user_id, value) values
           ($1, $3, 1), ($1, $4, 1), ($2, $3, -1), ($5, $4, 1)`,
        [first, second, OTHER_STUDENT, ADMIN, others],
      )

      // 3 posts; +1 +1 on the first, -1 on the second. The vote on another user's post doesn't count.
      assertEquals(await db.as(STUDENT).query(stats), [
        { check_in_count: 3, upvote_total: 2, downvote_total: 1 },
      ])
      assertEquals(await db.as(OTHER_STUDENT).query(stats), [
        { check_in_count: 1, upvote_total: 1, downvote_total: 0 },
      ])
    }))

  await t.step('signed-out users cannot call it', () =>
    withDb(async (db) => {
      await seed(db)
      await assertPgError(db.as(null).query(stats), INSUFFICIENT_PRIVILEGE)
    }))
})
