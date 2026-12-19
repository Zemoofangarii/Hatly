// Default admin-configurable rules. Stored versioned in DB (pricing_rule_sets).
// Every order stores the rule-set version it was quoted with.
export const DEFAULT_RULES = Object.freeze({
  version: 1,
  baseFee: 20,
  perKm: 8,
  // weight tiers (kg). Eligibility uses the tier's upper bound for light/medium;
  // heavy / xheavy REQUIRE a numeric kg estimate from the customer.
  tiers: {
    light:  { min: 0,  max: 2,  surcharge: 0 },
    medium: { min: 2,  max: 5,  surcharge: 8 },
    heavy:  { min: 5,  max: 15, surcharge: 18 },
    xheavy: { min: 15, max: 30, surcharge: 32 }, // max = hardMaxKg
  },
  vehicles: {
    foot:      { maxKm: 1.5, maxKg: 3,  tierFee: 0 },
    bicycle:   { maxKm: 5,   maxKg: 8,  tierFee: 0 },
    motorbike: { maxKm: 25,  maxKg: 30, tierFee: 4 },
  },
  hardMaxKg: 30,
  maxServiceKm: 25,
  commissionRate: 0.15,
  minCourierPayout: 25,       // Hatly tops up if 85% of the fee is lower
  deadheadFreeKm: 1.5,        // courier -> shop distance not paid extra up to this
  deadheadBonusPerKm: 2,      // paid by Hatly beyond the free distance
  quoteTtlSec: 300,
  offerTimeoutSec: 45,
  maxSequentialOffers: 3,
  substitutionTimeoutSec: 180,
  maxEstimatedReceipt: 1500,  // customer cannot request more cash than this
  receiptTolerancePct: 0.25,
  receiptToleranceFlat: 30,
  receiptNoEstimateAllowance: 150,
  receiptPhotoThreshold: 300,
  cancelFeeAtShop: 10,        // customer cancels after courier arrived at shop, before purchase
  waitFeeAfterMin: 5,
  noShowWaitMin: 10,
  noShowFee: 15,
  courierDebtLimit: 500,      // commission owed >= limit => no new offers
});
