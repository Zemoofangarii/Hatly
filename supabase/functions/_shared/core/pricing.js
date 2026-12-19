import { DEFAULT_RULES } from './rules.js';

const r2 = (n) => Math.round(n * 100) / 100;
export const roundEgp = (n) => Math.floor(r2(n) + 0.5); // round half up

export class HatlyError extends Error {
  constructor(code, message, extra = {}) {
    super(message || code);
    this.code = code;
    Object.assign(this, extra);
  }
}

/** Weight (kg) used for eligibility checks. */
export function effectiveKg(tier, kg, rules = DEFAULT_RULES) {
  const t = rules.tiers[tier];
  if (!t) throw new HatlyError('INVALID_TIER', `Unknown weight tier: ${tier}`);
  if (tier === 'light' || tier === 'medium') return t.max; // conservative upper bound
  if (typeof kg !== 'number' || !(kg > 0)) {
    throw new HatlyError('WEIGHT_REQUIRED', `Tier ${tier} requires an estimated weight in kg`);
  }
  if (kg < t.min || (tier !== 'xheavy' && kg > t.max)) {
    throw new HatlyError('WEIGHT_OUT_OF_TIER', `${kg} kg is outside tier ${tier}`);
  }
  return kg;
}

/** Which vehicles can carry this order, and why others cannot. */
export function eligibility({ distanceKm, tier, kg }, rules = DEFAULT_RULES) {
  const w = effectiveKg(tier, kg, rules);
  const eligible = [];
  const rejected = {};
  for (const [name, v] of Object.entries(rules.vehicles)) {
    if (distanceKm > v.maxKm) rejected[name] = 'DISTANCE_TOO_LONG';
    else if (w > v.maxKg) rejected[name] = 'TOO_HEAVY';
    else eligible.push(name);
  }
  return { weightKg: w, eligible, rejected };
}

/** Delivery fee for one vehicle. Rounded once, at the end. */
export function deliveryFee({ distanceKm, tier, vehicle }, rules = DEFAULT_RULES) {
  const v = rules.vehicles[vehicle];
  if (!v) throw new HatlyError('INVALID_VEHICLE', vehicle);
  const lines = {
    base: rules.baseFee,
    distance: r2(distanceKm * rules.perKm),
    weight: rules.tiers[tier].surcharge,
    vehicle: v.tierFee,
  };
  const raw = lines.base + lines.distance + lines.weight + lines.vehicle;
  return { lines, raw: r2(raw), total: roundEgp(raw) };
}

/** Split a fee between courier and Hatly. */
export function splitFee(fee, { pickupKm = 0 } = {}, rules = DEFAULT_RULES) {
  const payoutBase = Math.max(roundEgp(fee * (1 - rules.commissionRate)), rules.minCourierPayout);
  const commission = Math.max(0, fee - payoutBase);
  const deadheadBonus = Math.max(0, roundEgp((pickupKm - rules.deadheadFreeKm) * rules.deadheadBonusPerKm));
  const platformSubsidy = Math.max(0, payoutBase - fee) + deadheadBonus; // Hatly pays this
  return {
    courierPayout: payoutBase + deadheadBonus,
    commission,                 // owed by courier to Hatly (they collected the cash)
    deadheadBonus,
    platformSubsidy,
  };
}

/**
 * Full quote. Throws NOT_SERVICEABLE_* if no vehicle fits.
 * Returns one option per eligible vehicle.
 */
export function quote(input, rules = DEFAULT_RULES, now = Date.now()) {
  const { distanceKm, tier, kg, estimatedReceipt = 0 } = input;
  if (!(distanceKm > 0)) throw new HatlyError('INVALID_DISTANCE');
  if (distanceKm > rules.maxServiceKm) throw new HatlyError('NOT_SERVICEABLE_DISTANCE', 'Too far', { max: rules.maxServiceKm });
  if (estimatedReceipt > rules.maxEstimatedReceipt) {
    throw new HatlyError('RECEIPT_ESTIMATE_TOO_HIGH', 'Estimated items exceed the cap', { max: rules.maxEstimatedReceipt });
  }
  const elig = eligibility({ distanceKm, tier, kg }, rules);
  if (elig.eligible.length === 0) {
    const tooHeavy = Object.values(elig.rejected).every((x) => x === 'TOO_HEAVY' || x === 'DISTANCE_TOO_LONG') &&
      elig.weightKg > Math.max(...Object.values(rules.vehicles).map((v) => v.maxKg));
    throw new HatlyError(tooHeavy ? 'NOT_SERVICEABLE_WEIGHT' : 'NOT_SERVICEABLE_VEHICLE', 'No eligible vehicle', {
      rejected: elig.rejected, maxKg: rules.hardMaxKg,
    });
  }
  const options = elig.eligible.map((vehicle) => {
    const fee = deliveryFee({ distanceKm, tier, vehicle }, rules);
    return { vehicle, ...fee, cashDue: fee.total + estimatedReceipt };
  });
  const recommended = options.reduce((a, b) => (b.total < a.total ? b : a)).vehicle;
  return {
    rulesVersion: rules.version,
    expiresAt: now + rules.quoteTtlSec * 1000,
    distanceKm, tier, weightKg: elig.weightKg,
    recommended, options,
  };
}

/** Customer must re-approve whenever the fee for the chosen courier differs from the shown quote. */
export function needsQuoteReapproval(prevFee, newFee) {
  return newFee > prevFee; // a cheaper fee is applied automatically
}
