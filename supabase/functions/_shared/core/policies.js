import { DEFAULT_RULES } from './rules.js';
import { roundEgp } from './pricing.js';

/** Statuses (see orderMachine.js) in which the customer may self-cancel and the resulting fee. */
export function cancellationPolicy(status, rules = DEFAULT_RULES) {
  switch (status) {
    case 'DRAFT': case 'MATCHING': case 'AWAITING_ACCEPTANCE': case 'NO_COURIERS':
    case 'REASSIGNING': case 'SHOP_CLOSED_PENDING':
      return { allowed: true, customerFee: 0, courierCompensation: 0 };
    case 'ASSIGNED': // courier heading to shop
      return { allowed: true, customerFee: 0, courierCompensation: 0 };
    case 'AT_SHOP': // arrived, nothing bought yet (guarded by order.purchasedAny)
      return { allowed: true, customerFee: rules.cancelFeeAtShop, courierCompensation: rules.cancelFeeAtShop };
    default: // purchased / on the way / delivered
      return { allowed: false, reason: 'PURCHASE_MADE', via: 'support' };
  }
}

/** Receipt amount entered by the courier vs the customer's estimate. */
export function checkReceipt({ estimate, actual }, rules = DEFAULT_RULES) {
  if (!(actual >= 0)) return { ok: false, code: 'INVALID_RECEIPT' };
  let allowed;
  if (!estimate) allowed = rules.receiptNoEstimateAllowance;
  else allowed = Math.max(estimate * (1 + rules.receiptTolerancePct), estimate + rules.receiptToleranceFlat);
  allowed = roundEgp(allowed);
  const requiresApproval = actual > allowed;
  const requiresPhoto = actual >= rules.receiptPhotoThreshold || (estimate ? actual > estimate : false);
  return { ok: true, allowed, requiresApproval, requiresPhoto, overBy: Math.max(0, actual - allowed) };
}

/** Customer's cash due at hand-off. Tip is optional and 100% the courier's. */
export function cashDue({ receipt, deliveryFee, waitFee = 0, noShowFee = 0, tip = 0, skippedItemsCredit = 0 }) {
  const total = receipt - skippedItemsCredit + deliveryFee + waitFee + noShowFee + tip;
  return Math.max(0, total);
}

/** Courier waiting at the door. */
export function waitingCharges(minutesWaited, rules = DEFAULT_RULES) {
  if (minutesWaited < rules.waitFeeAfterMin) return { waitFee: 0, state: 'WAITING' };
  if (minutesWaited < rules.noShowWaitMin) return { waitFee: rules.noShowFee / 3 | 0, state: 'WAITING_FEE' };
  return { waitFee: rules.noShowFee, state: 'NO_SHOW_ELIGIBLE' };
}

/** Courier availability gate. */
export function courierCanReceiveOffers(c, owedCommission, rules = DEFAULT_RULES) {
  if (c.verification !== 'active') return { ok: false, code: 'NOT_VERIFIED' };
  if (!c.online) return { ok: false, code: 'OFFLINE' };
  if (c.hasActiveOrder) return { ok: false, code: 'BUSY' };
  if (owedCommission >= rules.courierDebtLimit) return { ok: false, code: 'SETTLE_BALANCE' };
  return { ok: true };
}

/** Item ids the courier may NOT buy without customer consent. */
export function itemNeedsApproval(item, substitutionsAllowed) {
  return !substitutionsAllowed || item.mustMatch === true;
}
