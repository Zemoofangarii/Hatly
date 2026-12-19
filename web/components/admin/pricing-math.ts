// Local copy of core/src/pricing.js (cannot import outside web/). Keep in sync.
export type VehicleKey = 'foot' | 'bicycle' | 'motorbike';
export type TierKey = 'light' | 'medium' | 'heavy' | 'xheavy';
export interface Rules {
  version?: number; baseFee: number; perKm: number;
  tiers: Record<TierKey, { min: number; max: number; surcharge: number }>;
  vehicles: Record<VehicleKey, { maxKm: number; maxKg: number; tierFee: number }>;
  hardMaxKg: number; maxServiceKm: number; commissionRate: number; minCourierPayout: number;
  deadheadFreeKm: number; deadheadBonusPerKm: number; quoteTtlSec: number; offerTimeoutSec: number;
  maxSequentialOffers: number; substitutionTimeoutSec: number; maxEstimatedReceipt: number;
  receiptTolerancePct: number; receiptToleranceFlat: number; receiptNoEstimateAllowance: number; receiptPhotoThreshold: number;
  cancelFeeAtShop: number; waitFeeAfterMin: number; noShowWaitMin: number; noShowFee: number; courierDebtLimit: number;
  [k: string]: any;
}
const r2 = (n: number) => Math.round(n * 100) / 100;
export const roundEgp = (n: number) => Math.floor(r2(n) + 0.5);

export function effectiveKg(tier: TierKey, kg: number | null, rules: Rules): { kg: number } | { error: string } {
  const t = rules.tiers[tier];
  if (tier === 'light' || tier === 'medium') return { kg: t.max };
  if (!(typeof kg === 'number' && kg > 0)) return { error: 'WEIGHT_REQUIRED' };
  if (kg < t.min || (tier !== 'xheavy' && kg > t.max)) return { error: 'WEIGHT_OUT_OF_TIER' };
  return { kg };
}
export function eligibility(i: { distanceKm: number; tier: TierKey; kg: number | null }, rules: Rules) {
  const w = effectiveKg(i.tier, i.kg, rules);
  if ('error' in w) return { error: w.error, eligible: [] as VehicleKey[], rejected: {} as Record<string, string> };
  const eligible: VehicleKey[] = []; const rejected: Record<string, string> = {};
  for (const [name, v] of Object.entries(rules.vehicles) as [VehicleKey, Rules['vehicles'][VehicleKey]][]) {
    if (i.distanceKm > v.maxKm) rejected[name] = 'DISTANCE_TOO_LONG';
    else if (w.kg > v.maxKg) rejected[name] = 'TOO_HEAVY';
    else eligible.push(name);
  }
  return { error: null as string | null, weightKg: w.kg, eligible, rejected };
}
export function deliveryFee(i: { distanceKm: number; tier: TierKey; vehicle: VehicleKey }, rules: Rules) {
  const lines = { base: rules.baseFee, distance: r2(i.distanceKm * rules.perKm), weight: rules.tiers[i.tier].surcharge, vehicle: rules.vehicles[i.vehicle].tierFee };
  const raw = lines.base + lines.distance + lines.weight + lines.vehicle;
  return { lines, raw: r2(raw), total: roundEgp(raw) };
}
export function splitFee(fee: number, pickupKm: number, rules: Rules) {
  const payoutBase = Math.max(roundEgp(fee * (1 - rules.commissionRate)), rules.minCourierPayout);
  const commission = Math.max(0, fee - payoutBase);
  const deadheadBonus = Math.max(0, roundEgp((pickupKm - rules.deadheadFreeKm) * rules.deadheadBonusPerKm));
  const platformSubsidy = Math.max(0, payoutBase - fee) + deadheadBonus;
  return { courierPayout: payoutBase + deadheadBonus, commission, deadheadBonus, platformSubsidy };
}

/** Flatten JSON to dot paths (for the "changes since last publish" list). */
export function flatten(o: any, prefix = '', out: Record<string, any> = {}) {
  for (const [k, v] of Object.entries(o ?? {})) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v, p, out); else out[p] = v;
  }
  return out;
}
export function diffRules(a: any, b: any) {
  const fa = flatten(a), fb = flatten(b); const keys = Array.from(new Set([...Object.keys(fa), ...Object.keys(fb)])).filter((k) => k !== 'version');
  return keys.filter((k) => JSON.stringify(fa[k]) !== JSON.stringify(fb[k])).map((k) => ({ path: k, from: fa[k], to: fb[k] }));
}
