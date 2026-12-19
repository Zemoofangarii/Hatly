-- The three role/admin functions that were added to 0003 after it was first run. Safe to run more than once.

-- a signed-in customer applies to become a courier (clients can't change their own role directly)
create or replace function become_courier(p_vehicle vehicle_type, p_name text) returns void language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is null then raise exception 'UNAUTHENTICATED'; end if;
  if exists (select 1 from profiles where id = auth.uid() and role = 'admin') then raise exception 'FORBIDDEN'; end if;
  update profiles set role = 'courier', full_name = coalesce(nullif(trim(p_name), ''), full_name) where id = auth.uid();
  insert into couriers(id, vehicle, verification) values (auth.uid(), p_vehicle, 'draft')
    on conflict (id) do update set vehicle = excluded.vehicle where couriers.verification in ('draft','rejected');
end $$;
grant execute on function become_courier(vehicle_type, text) to authenticated;

-- courier finished uploading documents: goes to the admin review queue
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

-- make the API see the new functions immediately
notify pgrst, 'reload schema';
