# Saved Spot Push Notifications (B-24)

## Database Webhook Setup

The `notify-saved-spots` Edge Function must be called whenever a new post is inserted into `public.post`.

In the hosted Supabase dashboard, create a Database Webhook with the following configuration:

- Name: `notify_saved_spots`
- Schema: `public`
- Table: `post`
- Event: `INSERT`
- HTTP method: `POST`
- Timeout: `5000 ms`

Endpoint:

`https://<project-ref>.supabase.co/functions/v1/notify-saved-spots`

Required headers:

- `Content-Type: application/json`
- `apikey: <Supabase secret API key>`

Keep all secret credentials server-side. Do not commit them to the repository.

## Local Development

For local testing, use the following webhook endpoint:

`http://host.docker.internal:54321/functions/v1/notify-saved-spots`

Use the local Supabase secret API key in the `apikey` header.

Manually configured local webhooks must be recreated after a database reset.

## Notification Behavior

- Only users who saved the location and enabled notifications are eligible.
- Post authors are excluded.
- Notifications are limited to one per user per location every 30 minutes.
- Signing out removes only the current device's token on a best-effort basis.
- Account deletion removes registered tokens through cascading deletion.

## Testing

Automated tests are available under `supabase/tests/` and cover notification eligibility, cooldown enforcement, token security, device-specific cleanup, and sign-out failure handling.

Run the backend tests using `npm run test:backend`.

## Deployment Notes

The webhook must be configured in the hosted Supabase environment before automatic notifications can be delivered. Deploying the Edge Function alone does not enable notification delivery.

End-to-end notification delivery requires a physical device, an Expo development build, and configured push notification credentials.