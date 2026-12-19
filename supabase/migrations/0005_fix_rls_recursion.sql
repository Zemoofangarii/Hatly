-- Fix "infinite recursion detected in policy for relation orders".
-- orders policy -> order_offers policy -> orders policy ... Break the loop with SECURITY DEFINER helpers
-- (they read the other table without triggering its RLS).

create or replace function has_open_offer(p_order uuid) returns boolean language sql stable security definer set search_path=public as $$
  select exists (select 1 from order_offers where order_id = p_order and courier_id = auth.uid() and status = 'sent') $$;

create or replace function is_order_customer(p_order uuid) returns boolean language sql stable security definer set search_path=public as $$
  select exists (select 1 from orders where id = p_order and customer_id = auth.uid()) $$;

create or replace function my_role() returns user_role language sql stable security definer set search_path=public as $$
  select role from profiles where id = auth.uid() $$;

grant execute on function has_open_offer(uuid), is_order_customer(uuid), my_role() to authenticated;

drop policy if exists orders_party on orders;
create policy orders_party on orders for select using (
  customer_id = auth.uid() or courier_id = auth.uid() or is_admin() or has_open_offer(id));

drop policy if exists offers_party on order_offers;
create policy offers_party on order_offers for select using (
  courier_id = auth.uid() or is_admin() or is_order_customer(order_id));

-- profiles update policy selected from profiles inside its own check (same recursion risk)
drop policy if exists profiles_upd on profiles;
create policy profiles_upd on profiles for update using (id = auth.uid())
  with check (id = auth.uid() and role = my_role());
