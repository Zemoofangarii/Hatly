-- Follow-ups found while building the UI. Run after 0001–0003.

-- numeric coordinates of an order (service role / edge functions)
create or replace function order_points(p_order uuid)
returns table(pickup_lat float8, pickup_lng float8, dropoff_lat float8, dropoff_lng float8)
language sql stable security definer set search_path=public as $$
  select st_y(pickup_geo::geometry), st_x(pickup_geo::geometry), st_y(dropoff_geo::geometry), st_x(dropoff_geo::geometry)
  from orders where id = p_order $$;
revoke all on function order_points(uuid) from public, anon, authenticated;
grant execute on function order_points(uuid) to service_role;

-- the two parties of an ACTIVE order may see each other's first name, vehicle and rating (never phone numbers)
create or replace function order_counterpart(p_order uuid)
returns table(user_id uuid, full_name text, vehicle vehicle_type, rating_avg numeric, rating_count int, trips_total int)
language sql stable security definer set search_path=public as $$
  select p.id, split_part(coalesce(p.full_name,''), ' ', 1), c.vehicle, c.rating_avg, c.rating_count, c.trips_total
  from orders o
  join profiles p on p.id = case when auth.uid() = o.customer_id then o.courier_id else o.customer_id end
  left join couriers c on c.id = p.id
  where o.id = p_order and (auth.uid() = o.customer_id or auth.uid() = o.courier_id) $$;
grant execute on function order_counterpart(uuid) to authenticated;

-- keep courier rating up to date when a customer rates
create or replace function trg_update_courier_rating() returns trigger language plpgsql security definer set search_path=public as $$
begin
  update couriers set rating_count = rating_count + 1,
    rating_avg = round(((coalesce(rating_avg,0) * rating_count) + new.stars)::numeric / (rating_count + 1), 2)
  where id = new.to_id;
  return new;
end $$;
create trigger ratings_update_courier after insert on ratings for each row execute function trg_update_courier_rating();

-- pools of offers: a courier may only see offers for orders that are still waiting
create policy offers_open on order_offers for select using (courier_id = auth.uid() and status = 'sent');
