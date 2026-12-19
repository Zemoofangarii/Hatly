// POST { pickup:{lat,lng,label}, dropoff:{lat,lng,label,address_id?}, delivery_note?, tier, kg?, items:[{name,qty,note,must_match,est_price}],
//        allow_substitutions?, estimated_receipt?, pay_with? } → creates the order, moves it DRAFT → MATCHING.
import { handler, roadKm, activeRules, need, wkt } from '../_shared/http.ts';
import { quote } from '../_shared/core/index.js';

handler(async ({ body: b, user, db, userDb }) => {
  need(b.pickup?.label && b.dropoff?.label && Array.isArray(b.items) && b.items.length > 0, 400, 'INVALID_INPUT');
  need(b.items.length <= 40 && b.items.every((i: any) => String(i.name ?? '').trim()), 400, 'INVALID_ITEMS');

  const { data: me } = await db.from('profiles').select('blocked, role').eq('id', user.id).single();
  need(me && !me.blocked, 403, 'ACCOUNT_BLOCKED');

  // a customer may only have a few unfinished orders at a time (abuse guard)
  const { count } = await db.from('orders').select('id', { count: 'exact', head: true })
    .eq('customer_id', user.id).not('status', 'in', '(DELIVERED,CANCELED,FAILED)');
  need((count ?? 0) < 3, 409, 'TOO_MANY_ACTIVE_ORDERS');

  const rules = await activeRules(db);
  const est = Number(b.estimated_receipt ?? b.items.reduce((s: number, i: any) => s + (i.est_price ?? 0) * (i.qty ?? 1), 0)) || 0;
  const distanceKm = await roadKm(b.pickup, b.dropoff);
  const [{ data: s1 }, { data: s2 }] = await Promise.all([
    db.rpc('point_served', { p_lat: b.pickup.lat, p_lng: b.pickup.lng }),
    db.rpc('point_served', { p_lat: b.dropoff.lat, p_lng: b.dropoff.lng }),
  ]);
  need(s1 && s2, 422, 'OUTSIDE_SERVICE_AREA');
  const q = quote({ distanceKm, tier: b.tier, kg: b.kg, estimatedReceipt: est }, rules);
  const rec = q.options.find((o: any) => o.vehicle === q.recommended);

  const { data: order, error } = await userDb.from('orders').insert({
    customer_id: user.id, status: 'DRAFT',
    pickup_label: b.pickup.label, pickup_geo: wkt(b.pickup),
    dropoff_label: b.dropoff.label, dropoff_geo: wkt(b.dropoff), dropoff_address_id: b.dropoff.address_id ?? null,
    delivery_note: b.delivery_note ?? null, distance_km: distanceKm, tier: b.tier, weight_kg: b.kg ?? null,
    allow_substitutions: b.allow_substitutions ?? true, rules_version: rules.version,
    quote_fee: rec.total, quote_expires_at: new Date(q.expiresAt).toISOString(), estimated_receipt: est,
  }).select('id, code').single();
  if (error) throw error;

  const { error: ie } = await userDb.from('order_items').insert(b.items.map((i: any, n: number) => ({
    order_id: order.id, position: n, name: String(i.name).trim().slice(0, 200), qty: Math.max(1, Math.min(99, i.qty ?? 1)),
    note: i.note ?? null, must_match: !!i.must_match, est_price: i.est_price ?? null,
  })));
  if (ie) throw ie;

  const { error: se } = await userDb.rpc('apply_order_event', { p_order: order.id, p_event: 'submit', p_payload: {} });
  if (se) throw se;
  return { order_id: order.id, code: order.code, quote: q };
});
