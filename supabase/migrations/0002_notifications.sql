-- Hatly notifications: in-app (realtime) + push (Web Push/FCM) + SMS fallback for action-required items.
-- Not yet executed against a database. Text/rules live in core/src/notifications.js (single source of truth).

-- ───────────── extend the in-app table created in 0001
alter table notifications
  add column order_id        uuid references orders on delete cascade,
  add column title           text,
  add column body            text,
  add column priority        text not null default 'normal',
  add column action_required boolean not null default false,
  add column stale_when_leaves order_status,     -- once the order leaves this status the item is obsolete (skip SMS, hide badge)
  add column data            jsonb not null default '{}',
  add column acked_at        timestamptz;
create index on notifications (user_id, created_at desc);
create index on notifications (user_id) where read_at is null;

-- one row per (notification, channel) attempt
create table notification_deliveries (
  id bigserial primary key,
  notification_id bigint not null references notifications on delete cascade,
  channel text not null check (channel in ('push','sms')),
  status text not null default 'pending' check (status in ('pending','sent','failed','skipped')),
  send_after timestamptz not null default now(),     -- SMS fallbacks are scheduled in the future
  attempts int not null default 0, last_error text, provider_id text, sent_at timestamptz
);
create index on notification_deliveries (status, send_after) where status = 'pending';

create table device_tokens (
  id bigserial primary key,
  user_id uuid not null references profiles on delete cascade,
  token text not null unique,                 -- FCM token or Web Push subscription JSON (stringified)
  kind text not null check (kind in ('webpush','fcm')),
  locale text, user_agent text, last_seen timestamptz not null default now(),
  failed_count int not null default 0
);
create index on device_tokens (user_id);

create table notification_prefs (
  user_id uuid primary key references profiles on delete cascade,
  orders boolean not null default true,       -- informational order updates (action-required ones are always sent)
  chat   boolean not null default true,
  promos boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table notification_deliveries enable row level security;   -- service role only (no policies)
alter table device_tokens enable row level security;
alter table notification_prefs enable row level security;
create policy tokens_own on device_tokens for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy prefs_own  on notification_prefs for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notif_mark on notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());
-- only read_at / acked_at may change from the client:
revoke update on notifications from authenticated;
grant update (read_at, acked_at) on notifications to authenticated;

-- register / refresh a device token (idempotent)
create or replace function register_device(p_token text, p_kind text, p_locale text default null)
returns void language sql security definer set search_path=public as $$
  insert into device_tokens(user_id, token, kind, locale, last_seen) values (auth.uid(), p_token, p_kind, p_locale, now())
  on conflict (token) do update set user_id = auth.uid(), locale = excluded.locale, last_seen = now(), failed_count = 0 $$;
grant execute on function register_device(text, text, text) to authenticated;

-- mark an action notification as handled (stops SMS fallback)
create or replace function ack_notification(p_id bigint) returns void language sql security definer set search_path=public as $$
  update notifications set acked_at = now(), read_at = coalesce(read_at, now()) where id = p_id and user_id = auth.uid() $$;
grant execute on function ack_notification(bigint) to authenticated;

-- ───────────── fan-out: every order event calls the Edge Function that builds & sends notifications
create extension if not exists pg_net;
create extension if not exists pg_cron;
create table if not exists app_config (key text primary key, value text not null);   -- insert: functions_url (https://<ref>.functions.supabase.co), service_key
alter table app_config enable row level security;

create or replace function trg_notify_order_event() returns trigger language plpgsql security definer set search_path=public as $$
declare base text; key text;
begin
  select value into base from app_config where key = 'functions_url';
  select value into key  from app_config where key = 'service_key';
  if base is null or key is null then return new; end if;     -- not configured (local dev): skip silently
  perform net.http_post(
    url := base || '/notify-order-event',
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || key),
    body := jsonb_build_object('event_id', new.id, 'order_id', new.order_id, 'event', new.event, 'payload', new.payload),
    timeout_milliseconds := 3000);
  return new;
end $$;
create trigger order_events_notify after insert on order_events for each row execute function trg_notify_order_event();

-- Other sources that call the same function path (via Edge Functions, not triggers): chat messages, issues, courier approval,
-- settlements, debt thresholds. New-courier & new-issue admin alerts:
create or replace function trg_notify_generic() returns trigger language plpgsql security definer set search_path=public as $$
declare base text; key text;
begin
  select value into base from app_config where key = 'functions_url';
  select value into key  from app_config where key = 'service_key';
  if base is null or key is null then return new; end if;
  perform net.http_post(
    url := base || '/notify-generic',
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || key),
    body := jsonb_build_object('table', tg_table_name, 'op', tg_op, 'record', to_jsonb(new), 'old', case when tg_op='UPDATE' then to_jsonb(old) end),
    timeout_milliseconds := 3000);
  return new;
end $$;
create trigger messages_notify  after insert on messages  for each row execute function trg_notify_generic();
create trigger issues_notify    after insert or update of status on issues for each row execute function trg_notify_generic();
create trigger couriers_notify  after insert or update of verification on couriers for each row execute function trg_notify_generic();
create trigger ledger_notify    after insert on courier_ledger for each row when (new.type in ('COMMISSION','SETTLEMENT')) execute function trg_notify_generic();

-- ───────────── sweeper: timers (offer expiry, substitution auto-skip, reminders, fallbacks) every 30 s
select cron.schedule('hatly-sweeper', '30 seconds', $$
  select net.http_post(
    url := (select value from app_config where key='functions_url') || '/notification-sweeper',
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || (select value from app_config where key='service_key')),
    body := '{}'::jsonb, timeout_milliseconds := 20000) $$);

-- housekeeping
select cron.schedule('hatly-notif-cleanup', '0 3 * * *', $$
  delete from notifications where created_at < now() - interval '60 days';
  delete from device_tokens where failed_count >= 5 or last_seen < now() - interval '120 days' $$);

-- (notifications is already in the supabase_realtime publication from 0001)
