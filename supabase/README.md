# Hatly on Supabase

Status: **written, not yet executed against a real project** — run it on a fresh project and expect to fix small SQL/TS errors. The pure logic in `../core` is tested (39 tests, `cd core && npm test`).

## Layout
| Path | What |
|---|---|
| `migrations/0001_schema.sql` | Tables, enums, RLS, transition table, `apply_order_event()`, `eligible_couriers()`, seed rules |
| `migrations/0002_notifications.sql` | Device tokens, prefs, deliveries, triggers, 30 s sweeper cron |
| `functions/notify-order-event` | Order event → notifications (push / in-app / SMS fallback) |
| `functions/notify-generic` | Chat, issues, courier approval, settlements |
| `functions/notification-sweeper` | Timers: offer expiry, substitution auto-skip, reminders, wait fees, offline courier, debt warnings |
| `functions/_shared/core` | **Generated copy** of `../core/src` (`cd core && npm run sync-core`) — do not edit |

## Setup
1. `supabase init` is already satisfied; `supabase link --project-ref <ref>` then `supabase db push`.
2. Auth → enable **Phone** provider (Twilio / MessageBird / Vonage) for OTP. Admins sign in with email + password + MFA.
3. Insert config (SQL editor): `insert into app_config values ('functions_url','https://<ref>.functions.supabase.co'),('service_key','<service role key>');` (keep this table unreadable by clients — RLS is on, no policies).
4. Secrets: `supabase secrets set VAPID_SUBJECT=mailto:ops@yourdomain VAPID_PUBLIC=… VAPID_PRIVATE=… TWILIO_SID=… TWILIO_TOKEN=… SMS_FROM=… FCM_PROJECT_ID=… FCM_ACCESS_TOKEN=…` (generate VAPID keys with `npx web-push generate-vapid-keys`; FCM only needed for a native Android app).
5. `cd core && npm run sync-core && cd .. && supabase functions deploy notify-order-event notify-generic notification-sweeper --no-verify-jwt` (they check the service key themselves).
6. Storage: create private buckets `receipts`, `courier-docs`, `issue-photos` with the policies sketched at the bottom of `0001`.
7. Make the first admin: sign up, then `update profiles set role='admin', admin_role='super' where phone='…';`.

## Still to write (Edge Functions that the screens need)
`quote` (calls `core.quote`, stores the quote), `create-order`, `request-courier` (inserts `order_offers`, then `apply_order_event('request_courier', {courierId})` — the payload's `courierId` is what routes the offer push), `match-couriers` (calls `eligible_couriers` + weight filter), `settle-balance` (admin, writes SETTLEMENT + audit_log), `approve-courier`, `masked-call`. All admin writes must append to `audit_log`.

## Client notes
- Customer / courier PWA: register the service worker, ask permission after the primer screen, then `supabase.rpc('register_device', { p_token: JSON.stringify(subscription), p_kind: 'webpush', p_locale })`.
- Subscribe with Realtime to `notifications` (filter `user_id=eq.<me>`) and `orders` for in-app updates; call `ack_notification(id)` when the user acts on an action-required item.
- iOS PWAs only receive Web Push when installed to the Home Screen — show that hint in the primer (N1).
