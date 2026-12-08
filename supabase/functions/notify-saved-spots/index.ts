
import "@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "@supabase/server";

interface NotificationRecipient {
  recipient_id: string;
  expo_push_token: string;
}

interface PushTicket {
  status: "ok" | "error";
  id?: string;
  message?: string;
  details?: {
    error?: string;
  };
}

const EXPO_PUSH_URL =
  "https://exp.host/--/api/v2/push/send";

export default {
  fetch: withSupabase(
    { auth: ["secret"] },
    async (req, ctx) => {
      if (req.method !== "POST") {
        return Response.json(
          { error: "Method not allowed" },
          { status: 405 },
        );
      }

      try {
        const payload = await req.json();

        // Only handle newly inserted posts.
        if (
          payload.type !== "INSERT" ||
          payload.table !== "post" ||
          payload.schema !== "public"
        ) {
          return Response.json({
            message: "Event ignored",
          });
        }

        const postId = payload.record?.post_id;

        if (!Number.isSafeInteger(postId) || postId <= 0) {
          return Response.json(
            { error: "Invalid post ID" },
            { status: 400 },
          );
        }

        const supabase = ctx.supabaseAdmin;

        // Select eligible recipients and apply the cooldown.
        const { data, error } = await supabase.rpc(
          "claim_saved_spot_notifications",
          { p_post_id: postId },
        );

        if (error) throw error;

        const recipients =
          (data ?? []) as NotificationRecipient[];

        if (recipients.length === 0) {
          return Response.json({
            message: "No eligible recipients",
            accepted: 0,
          });
        }

        const headers: Record<string, string> = {
          "Content-Type": "application/json",
          Accept: "application/json",
        };

        // Optional Expo enhanced push security.
        // The access token must remain server-side.
        const accessToken = Deno.env.get(
          "EXPO_ACCESS_TOKEN",
        );

        if (accessToken) {
          headers.Authorization = `Bearer ${accessToken}`;
        }

        let accepted = 0;
        let failed = 0;

        // Expo accepts up to 100 messages per request.
        for (let i = 0; i < recipients.length; i += 100) {
          const batch = recipients.slice(i, i + 100);

          const messages = batch.map((recipient) => ({
            to: recipient.expo_push_token,
            sound: "default",
            title: "Saved spot update",
            body: "A study spot you saved has a new report.",
            channelId: "default",
            data: {
              postId,
              type: "saved_spot_update",
            },
          }));

          const response = await fetch(EXPO_PUSH_URL, {
            method: "POST",
            headers,
            body: JSON.stringify(messages),
          });

          if (!response.ok) {
            failed += batch.length;

            console.error(
              "Expo push request failed",
              response.status,
            );

            continue;
          }

          const result = await response.json();

          const tickets: PushTicket[] = Array.isArray(
            result.data,
          )
            ? result.data
            : [];

          for (let j = 0; j < batch.length; j++) {
            const ticket = tickets[j];

            if (ticket?.status === "ok") {
              accepted++;
              continue;
            }

            failed++;

            // Remove tokens for unregistered devices.
            if (
              ticket?.details?.error ===
              "DeviceNotRegistered"
            ) {
              const { error: deleteError } = await supabase
                .from("push_token")
                .delete()
                .eq("user_id", batch[j].recipient_id)
                .eq(
                  "expo_push_token",
                  batch[j].expo_push_token,
                );

              if (deleteError) {
                console.error(
                  "Failed to remove invalid token",
                );
              }
            }
          }
        }

        return Response.json({
          message: "Notification dispatch completed",
          accepted,
          failed,
        });
      } catch (err) {
        console.error("Notification dispatch failed", err);

        return Response.json(
          { error: "Notification dispatch failed" },
          { status: 500 },
        );
      }
    },
  ),
};
