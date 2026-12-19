-- Catch-up for databases created from an earlier copy of 0001. Safe to run more than once.

-- columns used by request-courier / courier_accept
alter table order_offers add column if not exists pickup_km numeric(5,2);
alter table order_offers add column if not exists bonus int not null default 0;
alter table order_offers add column if not exists is_pool boolean not null default false;

-- latest version of the single write path for order state (pool offers, decline, far-pickup bonus)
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

revoke all on function apply_order_event(uuid, text, jsonb) from public;

notify pgrst, 'reload schema';
