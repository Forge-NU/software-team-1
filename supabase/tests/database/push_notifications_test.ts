import { assertEquals } from "jsr:@std/assert@1";
import { assertPgError, OTHER_STUDENT, seed, STUDENT, withDb } from "./db.ts";

const INSUFFICIENT_PRIVILEGE = "42501";

type DbArg = Parameters<Parameters<typeof withDb>[0]>[0];

const TOKEN_A = "ExponentPushToken[test-device-a]";
const TOKEN_B = "ExponentPushToken[test-device-b]";
const TOKEN_C = "ExponentPushToken[test-device-c]";

/**
 * Creates a test location, saved spots, notification preferences,
 * registered push tokens, and a post by OTHER_STUDENT.
 */
async function setup(db: DbArg) {
  const { locationId } = await seed(db);

  await db.query(
    `insert into public.saved_spot (user_id, location_id)
     values ($1, $3), ($2, $3)`,
    [STUDENT, OTHER_STUDENT, locationId],
  );

  await db.query(
    `insert into public.user_preferences
       (user_id, notify_saved_updates)
     values ($1, true), ($2, true)
     on conflict (user_id)
     do update set notify_saved_updates = true`,
    [STUDENT, OTHER_STUDENT],
  );

  await db.query(
    `insert into public.push_token
       (user_id, expo_push_token, platform)
     values ($1, $3, 'ios'), ($2, $4, 'ios')`,
    [STUDENT, OTHER_STUDENT, TOKEN_A, TOKEN_B],
  );

  const path = `${OTHER_STUDENT}/notification-test.jpg`;

  await db.query(
    `insert into storage.objects (bucket_id, name)
     values ('post-photos', $1)`,
    [path],
  );

  const [{ post_id: postId }] = await db.as(OTHER_STUDENT).query<
    { post_id: number }
  >(
    `select public.create_post(
        $1,
        null::bigint,
        3::smallint,
        null::smallint,
        null::real,
        null::text,
        $2
      ) as post_id`,
    [locationId, [path]],
  );

  return { locationId, postId };
}

/** Claims eligible notification recipients for a post. */
function claim(db: DbArg, postId: number) {
  return db.query<{
    recipient_id: string;
    expo_push_token: string;
  }>(
    `select *
     from public.claim_saved_spot_notifications($1)`,
    [postId],
  );
}

Deno.test("saved spot notifications", async (t) => {
  await t.step(
    "selects an opted-in user who saved the spot",
    () =>
      withDb(async (db) => {
        const { postId } = await setup(db);

        assertEquals(await claim(db, postId), [
          {
            recipient_id: STUDENT,
            expo_push_token: TOKEN_A,
          },
        ]);
      }),
  );

  await t.step(
    "does not notify users who disabled notifications",
    () =>
      withDb(async (db) => {
        const { postId } = await setup(db);

        await db.query(
          `update public.user_preferences
           set notify_saved_updates = false
           where user_id = $1`,
          [STUDENT],
        );

        assertEquals(await claim(db, postId), []);
      }),
  );

  await t.step(
    "does not notify the author of a post",
    () =>
      withDb(async (db) => {
        const { postId } = await setup(db);

        const recipients = await claim(db, postId);

        assertEquals(
          recipients.some(
            (row) => row.recipient_id === OTHER_STUDENT,
          ),
          false,
        );
      }),
  );

  await t.step(
    "does not notify users who have not saved the spot",
    () =>
      withDb(async (db) => {
        const { locationId, postId } = await setup(db);

        await db.query(
          `delete from public.saved_spot
           where user_id = $1 and location_id = $2`,
          [STUDENT, locationId],
        );

        assertEquals(await claim(db, postId), []);
      }),
  );

  await t.step(
    "does not notify users without registered tokens",
    () =>
      withDb(async (db) => {
        const { postId } = await setup(db);

        await db.query(
          `delete from public.push_token
           where user_id = $1`,
          [STUDENT],
        );

        assertEquals(await claim(db, postId), []);
      }),
  );

  await t.step(
    "prevents repeated notifications within 30 minutes",
    () =>
      withDb(async (db) => {
        const { postId } = await setup(db);

        assertEquals((await claim(db, postId)).length, 1);
        assertEquals(await claim(db, postId), []);
      }),
  );

  await t.step(
    "allows notifications after the cooldown expires",
    () =>
      withDb(async (db) => {
        const { locationId, postId } = await setup(db);

        assertEquals((await claim(db, postId)).length, 1);

        await db.query(
          `update public.saved_spot_notification_log
           set last_notified_at = now() - interval '31 minutes'
           where user_id = $1 and location_id = $2`,
          [STUDENT, locationId],
        );

        assertEquals((await claim(db, postId)).length, 1);
      }),
  );

  await t.step(
    "selects only one device per recipient",
    () =>
      withDb(async (db) => {
        const { postId } = await setup(db);

        await db.query(
          `insert into public.push_token
             (user_id, expo_push_token, platform, updated_at)
           values ($1, $2, 'android', now() + interval '1 second')`,
          [STUDENT, TOKEN_C],
        );

        assertEquals(await claim(db, postId), [
          {
            recipient_id: STUDENT,
            expo_push_token: TOKEN_C,
          },
        ]);
      }),
  );

  await t.step(
    "ordinary users cannot claim notification recipients",
    () =>
      withDb(async (db) => {
        const { postId } = await setup(db);

        await assertPgError(
          db.as(STUDENT).query(
            `select *
             from public.claim_saved_spot_notifications($1)`,
            [postId],
          ),
          INSUFFICIENT_PRIVILEGE,
        );
      }),
  );
});

Deno.test("push token security and cleanup", async (t) => {
  await t.step(
    "users can only read their own tokens",
    () =>
      withDb(async (db) => {
        await setup(db);

        assertEquals(
          await db.as(STUDENT).query(
            `select expo_push_token
             from public.push_token`,
          ),
          [{ expo_push_token: TOKEN_A }],
        );
      }),
  );

  await t.step(
    "users cannot register tokens for another user",
    () =>
      withDb(async (db) => {
        await setup(db);

        await assertPgError(
          db.as(STUDENT).query(
            `insert into public.push_token
               (user_id, expo_push_token, platform)
             values ($1, $2, 'ios')`,
            [OTHER_STUDENT, TOKEN_C],
          ),
          INSUFFICIENT_PRIVILEGE,
        );
      }),
  );

  await t.step(
    "users cannot delete another user’s token",
    () =>
      withDb(async (db) => {
        await setup(db);

        assertEquals(
          await db.as(STUDENT).query(
            `delete from public.push_token
             where user_id = $1
             returning expo_push_token`,
            [OTHER_STUDENT],
          ),
          [],
        );
      }),
  );

  await t.step(
    "deleting one device token preserves other devices",
    () =>
      withDb(async (db) => {
        await setup(db);

        await db.as(STUDENT).query(
          `insert into public.push_token
             (user_id, expo_push_token, platform)
           values ($1, $2, 'android')`,
          [STUDENT, TOKEN_C],
        );

        await db.as(STUDENT).query(
          `delete from public.push_token
           where user_id = $1
             and expo_push_token = $2`,
          [STUDENT, TOKEN_A],
        );

        assertEquals(
          await db.as(STUDENT).query(
            `select expo_push_token
             from public.push_token`,
          ),
          [{ expo_push_token: TOKEN_C }],
        );

        assertEquals(
          await db.as(OTHER_STUDENT).query(
            `select expo_push_token
             from public.push_token`,
          ),
          [{ expo_push_token: TOKEN_B }],
        );
      }),
  );

  await t.step(
    "account deletion removes registered push tokens",
    () =>
      withDb(async (db) => {
        await setup(db);

        await db.query(
          `delete from auth.users where id = $1`,
          [STUDENT],
        );

        assertEquals(
          await db.query(
            `select expo_push_token
             from public.push_token
             where user_id = $1`,
            [STUDENT],
          ),
          [],
        );
      }),
  );
});
