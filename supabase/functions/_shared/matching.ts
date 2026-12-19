// Candidate couriers for an order: SQL (location, debt, availability) + weight eligibility from core.
import { etaMin } from './http.ts';
import { eligibility, deliveryFee } from './core/index.js';

export async function candidates(db: any, order: any, rules: any, radiusM = 4000) {
  const { data: cands, error } = await db.rpc('eligible_couriers', { p_order: order.id, p_radius_m: radiusM });
  if (error) throw error;
  const elig = eligibility({ distanceKm: Number(order.distance_km), tier: order.tier, kg: order.weight_kg ? Number(order.weight_kg) : undefined }, rules);
  const ids = (cands ?? []).filter((c: any) => elig.eligible.includes(c.vehicle)).map((c: any) => c.courier_id);
  if (!ids.length) return [];
  const [{ data: profs }, { data: busyOffers }] = await Promise.all([
    db.from('profiles').select('id, full_name').in('id', ids),
    db.from('order_offers').select('courier_id').in('courier_id', ids).eq('status', 'sent').gt('expires_at', new Date().toISOString()),
  ]);
  const busy = new Set((busyOffers ?? []).map((o: any) => o.courier_id));
  return (cands ?? [])
    .filter((c: any) => elig.eligible.includes(c.vehicle) && !busy.has(c.courier_id))
    .map((c: any) => {
      const fee = deliveryFee({ distanceKm: Number(order.distance_km), tier: order.tier, vehicle: c.vehicle }, rules).total;
      const pickupKm = Math.round((c.distance_m / 1000) * 1.3 * 100) / 100;
      const bonus = Math.max(0, Math.round((pickupKm - rules.deadheadFreeKm) * rules.deadheadBonusPerKm));
      return {
        courier_id: c.courier_id, name: (profs ?? []).find((p: any) => p.id === c.courier_id)?.full_name ?? '—',
        vehicle: c.vehicle, rating: c.rating, fee: fee, eta_min: etaMin(pickupKm, c.vehicle), pickup_km: pickupKm, bonus,
        cash_due: fee + (order.estimated_receipt ?? 0),
      };
    })
    .sort((a: any, b: any) => a.eta_min - b.eta_min);
}
