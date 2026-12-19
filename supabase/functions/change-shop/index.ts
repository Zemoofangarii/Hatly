// POST { order_id, pickup:{lat,lng,label} } — customer picks another shop after "shop closed".
// Re-quotes server-side (new distance/fee), rewrites the pickup, then runs the change_shop event (→ MATCHING).
import { handler, need, roadKm, activeRules, wkt, HttpError } from '../_shared/http.ts';
import { quote } from '../_shared/core/index.js';

handler(async ({ body, user, db, userDb }) => {
  const { order_id, pickup } = body;
  need(order_id && pickup?.label && typeof pickup.lat === 'number' && typeof pickup.lng === 'number', 400, 'INVALID_INPUT');
  const { data: o } = await userDb.from('orders').select('*, dropoff:dropoff_geo').eq('id', order_id).single();
  need(o && o.customer_id === user.id, 404, 'ORDER_NOT_FOUND');
  need(o.status === 'SHOP_CLOSED_PENDING', 409, 'INVALID_STATE', { status: o.status });

  // dropoff coordinates: ask PostGIS for them as numbers
  const { data: pts, error: pe } = await db.rpc('order_points', { p_order: order_id });
  if (pe || !pts?.[0]) throw pe ?? new HttpError(500, 'NO_POINTS');
  const drop = { lat: pts[0].dropoff_lat, lng: pts[0].dropoff_lng };

  const { data: served } = await db.rpc('point_served', { p_lat: pickup.lat, p_lng: pickup.lng });
  need(served, 422, 'OUTSIDE_SERVICE_AREA');
  const rules = await activeRules(db);
  const distanceKm = await roadKm(pickup, drop);
  const q = quote({ distanceKm, tier: o.tier, kg: o.weight_kg ? Number(o.weight_kg) : undefined, estimatedReceipt: o.estimated_receipt }, rules, Date.now());
  const rec = q.options.find((x: any) => x.vehicle === q.recommended);

  const { error } = await db.from('orders').update({
    pickup_label: String(pickup.label).slice(0, 200), pickup_geo: wkt(pickup), distance_km: distanceKm,
    quote_fee: rec.total, quote_expires_at: new Date(q.expiresAt).toISOString(), rules_version: rules.version,
  }).eq('id', order_id).eq('status', 'SHOP_CLOSED_PENDING');
  if (error) throw error;

  const { error: ee } = await userDb.rpc('apply_order_event', { p_order: order_id, p_event: 'change_shop', p_payload: { label: pickup.label } });
  if (ee) throw ee;
  return { ok: true, quote: q };
});
