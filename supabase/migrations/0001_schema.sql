-- Hatly (هاتلى) — Supabase schema. Run with `supabase db push`.
-- NOT yet executed against a database: run it on a fresh Supabase project and fix anything the linter flags.
-- Money columns are integer EGP. Distances in km, weights in kg.
create extension if not exists postgis;
create extension if not exists pgcrypto;

-- ───────────── enums
create type user_role        as enum ('customer','courier','admin');
create type admin_role       as enum ('super','ops','finance','support');
create type vehicle_type     as enum ('foot','bicycle','motorbike');
create type verification     as enum ('draft','pending_id','active','rejected','suspended');
create type weight_tier      as enum ('light','medium','heavy','xheavy');
create type order_status     as enum ('DRAFT','MATCHING','AWAITING_ACCEPTANCE','NO_COURIERS','ASSIGNED','AT_SHOP',
  'SUBSTITUTION_PENDING','SHOP_CLOSED_PENDING','RECEIPT_APPROVAL','ON_THE_WAY','AT_DROPOFF','NO_SHOW_REVIEW',
  'REASSIGNING','DELIVERED','CANCELED','FAILED');
create type offer_status     as enum ('sent','accepted','declined','expired','withdrawn');
create type item_status      as enum ('pending','bought','skipped','substituted');
create type ledger_type      as enum ('COMMISSION','COD_COLLECTED','PLATFORM_CREDIT','SETTLEMENT','ADJUSTMENT','REFUND_CLAWBACK');
create type issue_type       as enum ('item_missing_or_wrong','cash_or_receipt','delivery_or_courier','other');
create type issue_status     as enum ('open','in_review','resolved','rejected');

-- ───────────── identity
create table profiles (
  id          uuid primary key references auth.users on delete cascade,
  role        user_role not null default 'customer',
  admin_role  admin_role,
  full_name   text,
  phone       text unique,
  locale      text not null default 'ar' check (locale in ('ar','en')),
  blocked     boolean not null default false,
  created_at  timestamptz not null default now()
);

create or replace function is_admin() returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from profiles where id = auth.uid() and role='admin' and not blocked) $$;
create or replace function admin_has(r admin_role) returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from profiles where id=auth.uid() and role='admin' and not blocked and (admin_role='super' or admin_role=r)) $$;

-- create a profile automatically for every new auth user (customer by default)
create or replace function handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into profiles(id, phone) values (new.id, new.phone) on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

create table addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles on delete cascade,
  label text not null, line text not null, building_notes text, delivery_note text,
  geo geography(point,4326) not null,
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);

create table zones (
  id uuid primary key default gen_random_uuid(),
  name_en text not null, name_ar text not null,
  area geography(polygon,4326) not null,
  active boolean not null default true
);

create table couriers (
  id uuid primary key references profiles on delete cascade,
  vehicle vehicle_type not null,
  verification verification not null default 'draft',
  rejection_reason text, suspension_reason text,
  national_id_path text, selfie_path text, license_path text,   -- Storage paths (private bucket)
  rating_avg numeric(3,2), rating_count int not null default 0,
  online boolean not null default false,
  trips_total int not null default 0,
  cancel_strikes int not null default 0
);

-- one hot row per online courier (upsert every ~5-10 s from the courier app)
create table courier_locations (
  courier_id uuid primary key references couriers on delete cascade,
  geo geography(point,4326) not null,
  heading numeric, updated_at timestamptz not null default now()
);
create index on courier_locations using gist (geo);

-- ───────────── pricing rules (versioned; one active global set)
create table pricing_rule_sets (
  version serial primary key,
  rules jsonb not null,           -- same shape as core/src/rules.js DEFAULT_RULES
  status text not null default 'draft' check (status in ('draft','active','archived')),
  zone_id uuid references zones,  -- null = global
  published_by uuid references profiles, published_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index one_active_global on pricing_rule_sets ((true)) where status='active' and zone_id is null;

-- ───────────── orders
create table orders (
  id uuid primary key default gen_random_uuid(),
  code text unique not null default ('HTL-' || lpad((floor(random()*90000)+10000)::text,5,'0')),
  customer_id uuid not null references profiles,
  courier_id  uuid references couriers,
  status order_status not null default 'DRAFT',
  zone_id uuid references zones,
  pickup_label text not null, pickup_geo geography(point,4326) not null,
  dropoff_address_id uuid references addresses, dropoff_label text not null,
  dropoff_geo geography(point,4326) not null, delivery_note text,
  distance_km numeric(5,2) not null,
  tier weight_tier not null, weight_kg numeric(5,1),
  allow_substitutions boolean not null default true,
  vehicle vehicle_type,
  rules_version int not null references pricing_rule_sets,
  quote_fee int, quote_expires_at timestamptz,
  delivery_fee int,                       -- agreed fee once a courier accepted
  courier_payout int, commission int, platform_subsidy int not null default 0,
  estimated_receipt int not null default 0 check (estimated_receipt >= 0 and estimated_receipt <= 1500),
  receipt_amount int, receipt_photo_path text,
  extra_fees int not null default 0,      -- wait / no-show fees
  tip int not null default 0,
  cancel_fee int not null default 0, cancel_by text, cancel_reason text,
  previous_couriers uuid[] not null default '{}',
  customer_unpaid_fee int not null default 0,   -- carried to the customer's next order
  delivered_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index on orders (customer_id, created_at desc);
create index on orders (courier_id, status);
create index on orders (status);

create table order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders on delete cascade,
  position int not null, name text not null, qty int not null default 1 check (qty>0),
  note text, must_match boolean not null default false,   -- "no substitutes for this item"
  est_price int,
  status item_status not null default 'pending',
  actual_price int,
  substitute_name text, substitute_price_delta int, substitution_response text  -- approved|skipped|timeout
);

create table order_offers (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders on delete cascade,
  courier_id uuid not null references couriers,
  vehicle vehicle_type not null, quoted_fee int not null, eta_min int,
  pickup_km numeric(5,2), bonus int not null default 0,   -- far-pickup bonus paid by Hatly
  is_pool boolean not null default false,
  status offer_status not null default 'sent',
  expires_at timestamptz not null, decline_reason text,
  created_at timestamptz not null default now()
);
create index on order_offers (courier_id, status);

create table order_events (
  id bigserial primary key, order_id uuid not null references orders on delete cascade,
  event text not null, actor text not null, actor_id uuid,
  from_status order_status, to_status order_status, payload jsonb not null default '{}',
  at timestamptz not null default now()
);
create index on order_events (order_id, at);

create table messages (
  id bigserial primary key, order_id uuid not null references orders on delete cascade,
  sender_id uuid not null references profiles, body text not null check (length(body) <= 1000),
  created_at timestamptz not null default now()
);

create table ratings (
  order_id uuid not null references orders, from_id uuid not null references profiles, to_id uuid not null references profiles,
  stars int not null check (stars between 1 and 5), tags text[], comment text,
  primary key (order_id, from_id)
);

create table issues (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders, reporter_id uuid not null references profiles,
  type issue_type not null, details text, photos text[] not null default '{}',
  status issue_status not null default 'open', assigned_to uuid references profiles,
  resolution text, refund_amount int, created_at timestamptz not null default now(), resolved_at timestamptz
);

-- ───────────── money (append-only)
create table courier_ledger (
  id bigserial primary key, courier_id uuid not null references couriers, order_id uuid references orders,
  type ledger_type not null, amount int not null,
  owed int not null,                      -- + courier owes Hatly; − reduces what courier owes
  memo text, method text, created_by uuid references profiles, at timestamptz not null default now()
);
create index on courier_ledger (courier_id, at);
create or replace function ledger_immutable() returns trigger language plpgsql as $$ begin raise exception 'LEDGER_IS_APPEND_ONLY'; end $$;
create trigger ledger_no_update before update or delete on courier_ledger for each row execute function ledger_immutable();

create view courier_balances with (security_invoker = true) as
  select courier_id, coalesce(sum(owed),0)::int as owed,
         coalesce(sum(amount) filter (where type='COD_COLLECTED' and at::date = current_date),0)::int as cod_today
  from courier_ledger group by courier_id;

create table audit_log (
  id bigserial primary key, actor_id uuid references profiles, action text not null, target text, diff jsonb, at timestamptz not null default now()
);

create table notifications (
  id bigserial primary key, user_id uuid not null references profiles, kind text not null, payload jsonb not null default '{}',
  read_at timestamptz, created_at timestamptz not null default now()
);

-- ───────────── transition table (mirrors core/src/orderMachine.js; keep in sync)
create table order_transitions (
  event text primary key, from_states order_status[] not null, to_status order_status, actors text[] not null
);
insert into order_transitions(event, from_states, to_status, actors) values
 ('submit','{DRAFT}','MATCHING','{customer}'),
 ('request_courier','{MATCHING}','AWAITING_ACCEPTANCE','{customer}'),
 ('withdraw_request','{AWAITING_ACCEPTANCE}','MATCHING','{customer}'),
 ('courier_accept','{AWAITING_ACCEPTANCE}','ASSIGNED','{courier}'),
 ('offer_declined','{AWAITING_ACCEPTANCE}','MATCHING','{courier,system}'),
 ('offer_expired','{AWAITING_ACCEPTANCE}','MATCHING','{system}'),
 ('no_couriers','{MATCHING}','NO_COURIERS','{system}'),
 ('retry_search','{NO_COURIERS}','MATCHING','{customer}'),
 ('courier_arrived','{ASSIGNED}','AT_SHOP','{courier}'),
 ('shop_closed','{ASSIGNED,AT_SHOP}','SHOP_CLOSED_PENDING','{courier}'),
 ('change_shop','{SHOP_CLOSED_PENDING}','MATCHING','{customer}'),
 ('propose_substitution','{AT_SHOP}','SUBSTITUTION_PENDING','{courier}'),
 ('resolve_substitution','{SUBSTITUTION_PENDING}','AT_SHOP','{customer,system}'),
 ('submit_receipt','{AT_SHOP}',null,'{courier}'),                 -- dynamic: ON_THE_WAY or RECEIPT_APPROVAL
 ('approve_receipt','{RECEIPT_APPROVAL}','ON_THE_WAY','{customer,admin}'),
 ('reject_receipt','{RECEIPT_APPROVAL}','AT_SHOP','{customer}'),
 ('courier_at_dropoff','{ON_THE_WAY}','AT_DROPOFF','{courier}'),
 ('report_no_show','{AT_DROPOFF}','NO_SHOW_REVIEW','{courier}'),
 ('deliver','{ON_THE_WAY,AT_DROPOFF}','DELIVERED','{courier}'),
 ('resolve_no_show','{NO_SHOW_REVIEW}',null,'{admin}'),            -- dynamic: DELIVERED or FAILED
 ('courier_cancel','{ASSIGNED,AT_SHOP,SUBSTITUTION_PENDING,SHOP_CLOSED_PENDING}','REASSIGNING','{courier}'),
 ('reassign','{REASSIGNING}','MATCHING','{system,admin}'),
 ('admin_reassign','{ASSIGNED,AT_SHOP,ON_THE_WAY}','REASSIGNING','{admin}'),
 ('customer_cancel','{DRAFT,MATCHING,AWAITING_ACCEPTANCE,NO_COURIERS,ASSIGNED,AT_SHOP,SUBSTITUTION_PENDING,SHOP_CLOSED_PENDING,REASSIGNING}','CANCELED','{customer}'),
 ('admin_cancel','{MATCHING,AWAITING_ACCEPTANCE,NO_COURIERS,ASSIGNED,AT_SHOP,SUBSTITUTION_PENDING,SHOP_CLOSED_PENDING,RECEIPT_APPROVAL,ON_THE_WAY,AT_DROPOFF,NO_SHOW_REVIEW,REASSIGNING}','CANCELED','{admin}'),
 ('system_cancel','{DRAFT,NO_COURIERS}','CANCELED','{system}');

create or replace function active_rules(p_version int default null) returns jsonb language sql stable as $$
  select rules from pricing_rule_sets
  where (p_version is null and status='active' and zone_id is null) or version = p_version
  limit 1 $$;

-- ───────────── THE write path for order state. Clients never UPDATE orders directly.
create or replace function apply_order_event(p_order uuid, p_event text, p_payload jsonb default '{}')
returns orders language plpgsql security definer set search_path=public as $$
declare
  o orders; t order_transitions; actor text; uid uuid := auth.uid(); rules jsonb;
  prev order_status; to_s order_status;
  allowed numeric; est int; amt int; need_photo boolean; need_appr boolean;
  payout int; comm int; fee int; v_bonus int := 0;
begin
  select * into o from orders where id = p_order for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  prev := o.status;
  rules := active_rules(o.rules_version);

  actor := case
    when auth.role() = 'service_role' then 'system'
    when is_admin() then 'admin'
    when o.customer_id = uid then 'customer'
    when o.courier_id = uid then 'courier'
    when p_event in ('courier_accept','offer_declined') and exists (
      select 1 from order_offers where order_id=o.id and courier_id=uid and status='sent' and expires_at > now()) then 'courier'
  end;
  if actor is null then raise exception 'ACTOR_NOT_ALLOWED'; end if;

  select * into t from order_transitions where event = p_event;
  if not found then raise exception 'UNKNOWN_EVENT'; end if;
  if o.status in ('DELIVERED','CANCELED','FAILED') then raise exception 'ORDER_CLOSED'; end if;
  if not (actor = any(t.actors)) then raise exception 'ACTOR_NOT_ALLOWED'; end if;
  if not (o.status = any(t.from_states)) then raise exception 'INVALID_STATE'; end if;
  to_s := t.to_status;

  -- ── guards & side effects
  if p_event = 'courier_accept' then
    update order_offers set status='accepted' where order_id=o.id and courier_id=uid and status='sent';
    update order_offers set status='withdrawn' where order_id=o.id and status='sent';
    o.courier_id := uid;
    select f.quoted_fee, f.vehicle, f.bonus into o.delivery_fee, o.vehicle, v_bonus from order_offers f where f.order_id=o.id and f.courier_id=uid and f.status='accepted';
    fee := o.delivery_fee;
    payout := greatest(floor(fee * (1 - (rules->>'commissionRate')::numeric) + 0.5)::int, (rules->>'minCourierPayout')::int);
    comm := greatest(0, fee - payout);
    -- far-pickup bonus (computed by request-courier) is paid by Hatly: courier gets it on top, Hatly books it as subsidy
    o.courier_payout := payout + v_bonus; o.commission := comm; o.platform_subsidy := greatest(0, payout - fee) + v_bonus;
  elsif p_event = 'offer_declined' then
    if actor = 'courier' then
      update order_offers set status='declined', decline_reason = p_payload->>'reason' where order_id=o.id and courier_id=uid and status='sent';
      -- pool mode: other offers still open => stay in AWAITING_ACCEPTANCE
      if exists (select 1 from order_offers where order_id=o.id and status='sent' and expires_at > now()) then
        insert into order_events(order_id, event, actor, actor_id, from_status, to_status, payload)
          values (o.id, 'offer_declined', 'courier', uid, prev, prev, p_payload);
        return o;
      end if;
    end if;
  elsif p_event in ('offer_expired','withdraw_request','no_couriers') then
    update order_offers set status = case when p_event='withdraw_request' then 'withdrawn'::offer_status else 'expired'::offer_status end
      where order_id=o.id and status='sent';
  elsif p_event = 'shop_closed' then
    if o.receipt_amount is not null then raise exception 'ALREADY_PURCHASED'; end if;
  elsif p_event = 'courier_cancel' then
    if coalesce(p_payload->>'reason','') = '' then raise exception 'REASON_REQUIRED'; end if;
    if o.receipt_amount is not null then raise exception 'ALREADY_PURCHASED_CONTACT_SUPPORT'; end if;
    o.previous_couriers := o.previous_couriers || o.courier_id;
    update couriers set cancel_strikes = cancel_strikes + 1 where id = o.courier_id;
    o.courier_id := null; o.vehicle := null; o.delivery_fee := null;
  elsif p_event = 'admin_reassign' then
    o.previous_couriers := o.previous_couriers || o.courier_id; o.courier_id := null;
  elsif p_event = 'customer_cancel' then
    if o.receipt_amount is not null then raise exception 'PURCHASE_MADE'; end if;
    o.cancel_by := 'customer';
    if o.status in ('AT_SHOP','SUBSTITUTION_PENDING') then
      o.cancel_fee := (rules->>'cancelFeeAtShop')::int;
      -- Hatly pays the courier now; the fee is charged to the customer's next order
      insert into courier_ledger(courier_id, order_id, type, amount, owed, memo)
        values (o.courier_id, o.id, 'PLATFORM_CREDIT', o.cancel_fee, -o.cancel_fee, 'cancel compensation');
      o.customer_unpaid_fee := o.cancel_fee;
    end if;
  elsif p_event = 'admin_cancel' then
    o.cancel_by := 'admin'; o.cancel_reason := p_payload->>'reason';
  elsif p_event = 'submit_receipt' then
    amt := (p_payload->>'amount')::int; est := o.estimated_receipt;
    if amt is null or amt < 0 then raise exception 'INVALID_RECEIPT'; end if;
    allowed := case when est = 0 then (rules->>'receiptNoEstimateAllowance')::numeric
      else greatest(est * (1 + (rules->>'receiptTolerancePct')::numeric), est + (rules->>'receiptToleranceFlat')::numeric) end;
    need_appr  := amt > floor(allowed + 0.5);
    need_photo := amt >= (rules->>'receiptPhotoThreshold')::int or (est > 0 and amt > est);
    if need_photo and coalesce(p_payload->>'photo_path','') = '' then raise exception 'RECEIPT_PHOTO_REQUIRED'; end if;
    o.receipt_amount := amt; o.receipt_photo_path := p_payload->>'photo_path';
    to_s := case when need_appr then 'RECEIPT_APPROVAL'::order_status else 'ON_THE_WAY'::order_status end;
  elsif p_event = 'reject_receipt' then
    o.receipt_amount := null; o.receipt_photo_path := null;
  elsif p_event = 'report_no_show' then
    if coalesce((p_payload->>'waited_min')::int,0) < (rules->>'noShowWaitMin')::int
       or coalesce((p_payload->>'call_attempts')::int,0) < 2 then raise exception 'WAIT_NOT_ELAPSED'; end if;
  elsif p_event = 'resolve_no_show' then
    to_s := case when p_payload->>'outcome' = 'delivered' then 'DELIVERED'::order_status else 'FAILED'::order_status end;
    o.extra_fees := o.extra_fees + (rules->>'noShowFee')::int;
  elsif p_event = 'change_shop' then
    -- the Edge Function re-quotes and rewrites pickup_*/distance_km/quote_fee BEFORE calling this
    o.courier_id := null; o.delivery_fee := null; o.vehicle := null;
  end if;

  if to_s = 'DELIVERED' then
    o.delivered_at := now();
    update couriers set trips_total = trips_total + 1 where id = o.courier_id;
    insert into courier_ledger(courier_id, order_id, type, amount, owed, memo) values
      (o.courier_id, o.id, 'COD_COLLECTED', coalesce(o.receipt_amount,0) + o.delivery_fee + o.extra_fees + o.tip, 0, 'cash collected from customer'),
      (o.courier_id, o.id, 'COMMISSION', o.commission, o.commission, null);
    if o.platform_subsidy > 0 then
      insert into courier_ledger(courier_id, order_id, type, amount, owed, memo)
        values (o.courier_id, o.id, 'PLATFORM_CREDIT', o.platform_subsidy, -o.platform_subsidy, 'min payout top-up');
    end if;
  end if;

  update orders set status=to_s, courier_id=o.courier_id, vehicle=o.vehicle, delivery_fee=o.delivery_fee,
    courier_payout=o.courier_payout, commission=o.commission, platform_subsidy=o.platform_subsidy,
    receipt_amount=o.receipt_amount, receipt_photo_path=o.receipt_photo_path, extra_fees=o.extra_fees,
    cancel_fee=o.cancel_fee, cancel_by=o.cancel_by, cancel_reason=o.cancel_reason,
    customer_unpaid_fee=o.customer_unpaid_fee,
    previous_couriers=o.previous_couriers, delivered_at=o.delivered_at, updated_at=now()
  where id = o.id returning * into o;

  insert into order_events(order_id, event, actor, actor_id, from_status, to_status, payload)
    values (o.id, p_event, actor, uid, prev, o.status, p_payload);
  return o;
end $$;
revoke all on function apply_order_event(uuid, text, jsonb) from public;
grant execute on function apply_order_event(uuid, text, jsonb) to authenticated, service_role;

-- ───────────── courier candidates (used by the `match-couriers` Edge Function)
create or replace function eligible_couriers(p_order uuid, p_radius_m int default 4000)
returns table(courier_id uuid, vehicle vehicle_type, distance_m float8, rating numeric)
language sql stable security definer set search_path=public as $$
  with o as (select * from orders where id = p_order),
       r as (select active_rules((select rules_version from o)) as rules)
  select c.id, c.vehicle, st_distance(l.geo, o.pickup_geo), c.rating_avg
  from o cross join r
  join couriers c on true
  join courier_locations l on l.courier_id = c.id
  left join courier_balances b on b.courier_id = c.id
  where c.verification='active' and c.online
    and l.updated_at > now() - interval '60 seconds'
    and st_dwithin(l.geo, o.pickup_geo, p_radius_m)
    and coalesce(b.owed,0) < (r.rules->>'courierDebtLimit')::int
    and not exists (select 1 from orders x where x.courier_id=c.id
          and x.status in ('ASSIGNED','AT_SHOP','SUBSTITUTION_PENDING','SHOP_CLOSED_PENDING','RECEIPT_APPROVAL','ON_THE_WAY','AT_DROPOFF','NO_SHOW_REVIEW'))
    and not (c.id = any(o.previous_couriers))
    and o.distance_km <= (r.rules->'vehicles'->(c.vehicle::text)->>'maxKm')::numeric
  order by st_distance(l.geo, o.pickup_geo) $$;
-- weight eligibility is applied in the Edge Function using core/src/pricing.js (needs the effective kg).

-- ───────────── RLS
alter table profiles enable row level security;          alter table addresses enable row level security;
alter table couriers enable row level security;          alter table courier_locations enable row level security;
alter table orders enable row level security;            alter table order_items enable row level security;
alter table order_offers enable row level security;      alter table order_events enable row level security;
alter table messages enable row level security;          alter table ratings enable row level security;
alter table issues enable row level security;            alter table courier_ledger enable row level security;
alter table pricing_rule_sets enable row level security; alter table zones enable row level security;
alter table audit_log enable row level security;         alter table notifications enable row level security;
alter table order_transitions enable row level security;

create policy transitions_read on order_transitions for select using (true);
create policy profiles_self   on profiles for select using (id = auth.uid() or is_admin());
create policy profiles_upd    on profiles for update using (id = auth.uid())
  with check (id = auth.uid() and role = (select p.role from profiles p where p.id = auth.uid()));
create policy addr_own        on addresses for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy addr_admin      on addresses for select using (is_admin());
create policy zones_read      on zones for select using (true);
create policy rules_read      on pricing_rule_sets for select using (status='active' or is_admin());
create policy rules_admin     on pricing_rule_sets for all using (admin_has('ops')) with check (admin_has('ops'));
create policy courier_self    on couriers for select using (id = auth.uid() or is_admin());
create policy courier_online  on couriers for update using (id = auth.uid() and verification='active') with check (id = auth.uid());
create policy courier_insert  on couriers for insert with check (id = auth.uid() and verification in ('draft','pending_id'));
-- approving / suspending couriers is done by admins through an Edge Function (service role) that also writes audit_log
create policy loc_self        on courier_locations for all using (courier_id = auth.uid()) with check (courier_id = auth.uid());
create policy loc_customer    on courier_locations for select using (
  exists (select 1 from orders o where o.courier_id = courier_locations.courier_id and o.customer_id = auth.uid()
          and o.status in ('ASSIGNED','AT_SHOP','ON_THE_WAY','AT_DROPOFF')) or is_admin());
create policy orders_party    on orders for select using (customer_id = auth.uid() or courier_id = auth.uid() or is_admin()
  or exists (select 1 from order_offers f where f.order_id = orders.id and f.courier_id = auth.uid() and f.status = 'sent'));
create policy orders_insert   on orders for insert with check (customer_id = auth.uid() and status = 'DRAFT');
-- no UPDATE policy on orders: every change goes through apply_order_event()
create policy items_party     on order_items for select using (exists (select 1 from orders o where o.id = order_id
  and (o.customer_id = auth.uid() or o.courier_id = auth.uid() or is_admin())));
create policy items_customer  on order_items for all
  using (exists (select 1 from orders o where o.id = order_id and o.customer_id = auth.uid() and o.status = 'DRAFT'))
  with check (exists (select 1 from orders o where o.id = order_id and o.customer_id = auth.uid() and o.status = 'DRAFT'));
create policy offers_party    on order_offers for select using (courier_id = auth.uid() or is_admin()
  or exists (select 1 from orders o where o.id = order_id and o.customer_id = auth.uid()));
create policy events_party    on order_events for select using (exists (select 1 from orders o where o.id = order_id
  and (o.customer_id = auth.uid() or o.courier_id = auth.uid() or is_admin())));
create policy msg_party       on messages for select using (exists (select 1 from orders o where o.id = order_id
  and (o.customer_id = auth.uid() or o.courier_id = auth.uid() or is_admin())));
create policy msg_send        on messages for insert with check (sender_id = auth.uid() and exists (select 1 from orders o
  where o.id = order_id and (o.customer_id = auth.uid() or o.courier_id = auth.uid())
  and o.status not in ('DELIVERED','CANCELED','FAILED','DRAFT')));
create policy ratings_party   on ratings for select using (from_id = auth.uid() or to_id = auth.uid() or is_admin());
create policy ratings_ins     on ratings for insert with check (from_id = auth.uid() and exists (select 1 from orders o
  where o.id = order_id and o.status='DELIVERED' and (o.customer_id = auth.uid() or o.courier_id = auth.uid())));
create policy issues_own      on issues for select using (reporter_id = auth.uid() or is_admin());
create policy issues_ins      on issues for insert with check (reporter_id = auth.uid());
create policy issues_admin    on issues for update using (admin_has('support'));
create policy ledger_self     on courier_ledger for select using (courier_id = auth.uid() or admin_has('finance'));
create policy audit_admin     on audit_log for select using (admin_has('super'));
create policy notif_own       on notifications for select using (user_id = auth.uid());

-- Couriers never get the customer's phone number via SQL. Calls/chat go through an Edge Function (masked number) or in-app chat.

-- ───────────── realtime
alter publication supabase_realtime add table orders, order_events, order_offers, messages, courier_locations, issues, notifications;

-- ───────────── storage buckets (create in dashboard or CLI): receipts, courier-docs, issue-photos — all PRIVATE.
-- receipts/{order_id}/*   : write = that order's courier; read = that order's customer, courier, admins
-- courier-docs/{courier_id}/* : write/read = that courier; read = admins (ops)
-- issue-photos/{issue_id}/*   : write/read = reporter; read = admins (support)

-- ───────────── seed: default pricing rules (keep in sync with core/src/rules.js)
insert into pricing_rule_sets(rules, status, published_at) values ('{
 "version":1,"baseFee":20,"perKm":8,
 "tiers":{"light":{"min":0,"max":2,"surcharge":0},"medium":{"min":2,"max":5,"surcharge":8},"heavy":{"min":5,"max":15,"surcharge":18},"xheavy":{"min":15,"max":30,"surcharge":32}},
 "vehicles":{"foot":{"maxKm":1.5,"maxKg":3,"tierFee":0},"bicycle":{"maxKm":5,"maxKg":8,"tierFee":0},"motorbike":{"maxKm":25,"maxKg":30,"tierFee":4}},
 "hardMaxKg":30,"maxServiceKm":25,"commissionRate":0.15,"minCourierPayout":25,"deadheadFreeKm":1.5,"deadheadBonusPerKm":2,
 "quoteTtlSec":300,"offerTimeoutSec":45,"maxSequentialOffers":3,"substitutionTimeoutSec":180,"maxEstimatedReceipt":1500,
 "receiptTolerancePct":0.25,"receiptToleranceFlat":30,"receiptNoEstimateAllowance":150,"receiptPhotoThreshold":300,
 "cancelFeeAtShop":10,"waitFeeAfterMin":5,"noShowWaitMin":10,"noShowFee":15,"courierDebtLimit":500}','active', now());
