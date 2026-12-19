// POST { pickup:{lat,lng}, dropoff:{lat,lng}, tier, kg?, estimatedReceipt? } → fee options per eligible vehicle.
// Stateless preview for the live-estimate UI. create-order recomputes everything server-side.
import { handler, roadKm, activeRules, need } from '../_shared/http.ts';
import { quote } from '../_shared/core/index.js';

handler(async ({ body, db }) => {
  const { pickup, dropoff, tier, kg, estimatedReceipt = 0 } = body;
  need(pickup && dropoff && tier, 400, 'INVALID_INPUT');
  const rules = await activeRules(db);
  const distanceKm = await roadKm(pickup, dropoff);
  const { data: served } = await db.rpc('point_served', { p_lat: pickup.lat, p_lng: pickup.lng });
  const { data: servedD } = await db.rpc('point_served', { p_lat: dropoff.lat, p_lng: dropoff.lng });
  need(served && servedD, 422, 'OUTSIDE_SERVICE_AREA');
  return quote({ distanceKm, tier, kg, estimatedReceipt }, rules); // throws HatlyError → 422 with code (NOT_SERVICEABLE_WEIGHT, …)
});
