-- Publishing pricing rules atomically, storage policies, small helpers. Not yet executed.

-- publish a draft rule set: archive the current active one, activate this one
create or replace function publish_rules(p_version int) returns void language plpgsql security definer set search_path=public as $$
begin
  if not admin_has('ops') then raise exception 'FORBIDDEN'; end if;
  update pricing_rule_sets set status='archived' where status='active' and zone_id is not distinct from (select zone_id from pricing_rule_sets where version=p_version);
  update pricing_rule_sets set status='active', published_by=auth.uid(), published_at=now() where version=p_version;
  insert into audit_log(actor_id, action, target) values (auth.uid(), 'publish_rules', p_version::text);
end $$;
grant execute on function publish_rules(int) to authenticated;

-- is this point inside any active zone? (no zones configured = everywhere is served)
create or replace function point_served(p_lat float8, p_lng float8) returns boolean language sql stable as $$
  select not exists (select 1 from zones where active) or exists (
    select 1 from zones where active and st_covers(area, st_setsrid(st_makepoint(p_lng, p_lat),4326)::geography)) $$;

-- admin dashboard KPIs in one call
create or replace function admin_overview() returns jsonb language plpgsql stable security definer set search_path=public as $$
declare r jsonb;
begin
  if not is_admin() then raise exception 'FORBIDDEN'; end if;
  select jsonb_build_object(
    'active_orders', (select count(*) from orders where status not in ('DRAFT','DELIVERED','CANCELED','FAILED')),
    'online_couriers', (select count(*) from couriers where online and verification='active'),
    'online_by_vehicle', (select coalesce(jsonb_object_agg(vehicle, n),'{}') from (select vehicle, count(*) n from couriers where online and verification='active' group by vehicle) x),
    'order_value_today', (select coalesce(sum(coalesce(receipt_amount,0)+coalesce(delivery_fee,0)),0) from orders where status='DELIVERED' and delivered_at::date = current_date),
    'delivery_fees_today', (select coalesce(sum(delivery_fee),0) from orders where status='DELIVERED' and delivered_at::date = current_date),
    'hatly_revenue_today', (select coalesce(sum(commission - platform_subsidy),0) from orders where status='DELIVERED' and delivered_at::date = current_date),
    'avg_delivery_min', (select coalesce(round(avg(extract(epoch from (delivered_at - created_at))/60)),0) from orders where status='DELIVERED' and delivered_at::date = current_date),
    'pending_commission', (select coalesce(sum(greatest(owed,0)),0) from courier_balances),
    'pending_couriers', (select count(*) from couriers where verification='pending_id'),
    'open_issues', (select count(*) from issues where status in ('open','in_review'))
  ) into r;
  return r;
end $$;
grant execute on function admin_overview() to authenticated;

-- ───────────── storage buckets + policies
insert into storage.buckets (id, name, public) values ('receipts','receipts',false), ('courier-docs','courier-docs',false), ('issue-photos','issue-photos',false)
  on conflict do nothing;

create policy receipts_write on storage.objects for insert to authenticated with check (
  bucket_id='receipts' and exists (select 1 from orders o where o.id::text = (storage.foldername(name))[1] and o.courier_id = auth.uid()));
create policy receipts_read on storage.objects for select to authenticated using (
  bucket_id='receipts' and exists (select 1 from orders o where o.id::text = (storage.foldername(name))[1]
    and (o.customer_id = auth.uid() or o.courier_id = auth.uid() or is_admin())));
create policy cdocs_write on storage.objects for insert to authenticated with check (
  bucket_id='courier-docs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy cdocs_read on storage.objects for select to authenticated using (
  bucket_id='courier-docs' and ((storage.foldername(name))[1] = auth.uid()::text or admin_has('ops')));
create policy issue_write on storage.objects for insert to authenticated with check (
  bucket_id='issue-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy issue_read on storage.objects for select to authenticated using (
  bucket_id='issue-photos' and ((storage.foldername(name))[1] = auth.uid()::text or admin_has('support')));

-- ───────────── role changes are NEVER done from the client; these RPCs are the only way
-- a signed-in customer applies to become a courier
create or replace function become_courier(p_vehicle vehicle_type, p_name text) returns void language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is null then raise exception 'UNAUTHENTICATED'; end if;
  if exists (select 1 from profiles where id = auth.uid() and role = 'admin') then raise exception 'FORBIDDEN'; end if;
  update profiles set role = 'courier', full_name = coalesce(nullif(trim(p_name), ''), full_name) where id = auth.uid();
  insert into couriers(id, vehicle, verification) values (auth.uid(), p_vehicle, 'draft')
    on conflict (id) do update set vehicle = excluded.vehicle where couriers.verification in ('draft','rejected');
end $$;
grant execute on function become_courier(vehicle_type, text) to authenticated;

-- courier finished uploading documents → goes to the admin review queue
create or replace function submit_courier_docs(p_national_id text, p_selfie text, p_license text default null) returns void
language plpgsql security definer set search_path=public as $$
begin
  update couriers set national_id_path = p_national_id, selfie_path = p_selfie, license_path = p_license,
    verification = 'pending_id', rejection_reason = null
  where id = auth.uid() and verification in ('draft','rejected');
  if not found then raise exception 'INVALID_STATE'; end if;
end $$;
grant execute on function submit_courier_docs(text, text, text) to authenticated;

-- admin blocks / unblocks a customer or courier
create or replace function admin_set_blocked(p_user uuid, p_blocked boolean) returns void language plpgsql security definer set search_path=public as $$
begin
  if not (admin_has('ops') or admin_has('support')) then raise exception 'FORBIDDEN'; end if;
  update profiles set blocked = p_blocked where id = p_user and role <> 'admin';
  insert into audit_log(actor_id, action, target, diff) values (auth.uid(), case when p_blocked then 'block_user' else 'unblock_user' end, p_user::text, null);
end $$;
grant execute on function admin_set_blocked(uuid, boolean) to authenticated;
