import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import { stub } from "jsr:@std/testing@1/mock";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Session } from "npm:@supabase/supabase-js@2";
import {
  PUSH_TOKEN_STORAGE_KEY,
  removePushTokens,
} from "../../../src/lib/pushTokens.ts";
import { supabase } from "./supabase.ts";

const TOKEN = "ExponentPushToken[test-device]";

Deno.test("push token cleanup", async (t) => {
  await t.step("does nothing when no token is stored locally", async () => {
    await AsyncStorage.clear();

    const sessionStub = stub(supabase.auth, "getSession");

    try {
      await removePushTokens();

      assertEquals(sessionStub.calls.length, 0);
    } finally {
      sessionStub.restore();
      await AsyncStorage.clear();
    }
  });

  await t.step("does not delete tokens without a session", async () => {
    await AsyncStorage.setItem(PUSH_TOKEN_STORAGE_KEY, TOKEN);

    const sessionStub = stub(
      supabase.auth,
      "getSession",
      async () => ({
        data: { session: null },
        error: null,
      }),
    );

    const fromStub = stub(supabase, "from");

    try {
      await removePushTokens();

      assertEquals(fromStub.calls.length, 0);

      assertEquals(
        await AsyncStorage.getItem(PUSH_TOKEN_STORAGE_KEY),
        TOKEN,
      );
    } finally {
      sessionStub.restore();
      fromStub.restore();
      await AsyncStorage.clear();
    }
  });

  await t.step("propagates storage failures", async () => {
    const storageStub = stub(
      AsyncStorage,
      "getItem",
      () => Promise.reject(new Error("Storage unavailable")),
    );

    try {
      await assertRejects(
        () => removePushTokens(),
        Error,
        "Storage unavailable",
      );
    } finally {
      storageStub.restore();
      await AsyncStorage.clear();
    }
  });

  await t.step("deletes only the current device token", async () => {
    await AsyncStorage.setItem(PUSH_TOKEN_STORAGE_KEY, TOKEN);

    const userId = "test-user";

    const session: Session = {
      access_token: "test-access-token",
      refresh_token: "test-refresh-token",
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      token_type: "bearer",
      user: {
        id: userId,
        aud: "authenticated",
        role: "authenticated",
        app_metadata: {},
        user_metadata: {},
        created_at: new Date().toISOString(),
        identities: [],
      },
    };

    const sessionStub = stub(
      supabase.auth,
      "getSession",
      async () => ({
        data: { session },
        error: null,
      }),
    );

    const filters: [string, string][] = [];

    const query = {
      delete() {
        return this;
      },

      eq(column: string, value: string) {
        filters.push([column, value]);

        if (filters.length === 2) {
          return Promise.resolve({ error: null });
        }

        return this;
      },
    };

    const fromStub = stub(
      supabase,
      "from",
      (() => query) as unknown as typeof supabase.from,
    );

    try {
      await removePushTokens();

      assertEquals(fromStub.calls[0].args, ["push_token"]);

      assertEquals(filters, [
        ["user_id", userId],
        ["expo_push_token", TOKEN],
      ]);

      assertEquals(
        await AsyncStorage.getItem(PUSH_TOKEN_STORAGE_KEY),
        null,
      );
    } finally {
      sessionStub.restore();
      fromStub.restore();
      await AsyncStorage.clear();
    }
  });
});
