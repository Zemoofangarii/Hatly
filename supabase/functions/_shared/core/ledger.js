import { DEFAULT_RULES } from './rules.js';
import { HatlyError } from './pricing.js';

/**
 * Append-only courier ledger. `owed` > 0 means the courier owes Hatly.
 * Cash collected from customers is informational (COD_COLLECTED, owed = 0):
 * the courier keeps the cash and only owes the commission.
 */
export const LEDGER = { COMMISSION: 'COMMISSION', COD_COLLECTED: 'COD_COLLECTED', PLATFORM_CREDIT: 'PLATFORM_CREDIT',
  SETTLEMENT: 'SETTLEMENT', ADJUSTMENT: 'ADJUSTMENT', REFUND_CLAWBACK: 'REFUND_CLAWBACK' };

export function entriesForDelivery({ orderId, courierId, receipt, fee, tip = 0, split, extraFees = 0 }) {
  const cod = receipt + fee + extraFees + tip;
  const e = [
    { type: LEDGER.COD_COLLECTED, orderId, courierId, amount: cod, owed: 0, memo: 'cash collected from customer' },
    { type: LEDGER.COMMISSION, orderId, courierId, amount: split.commission, owed: split.commission },
  ];
  if (split.platformSubsidy > 0) {
    // Hatly pays top-up / deadhead bonus => reduces what courier owes
    e.push({ type: LEDGER.PLATFORM_CREDIT, orderId, courierId, amount: split.platformSubsidy, owed: -split.platformSubsidy });
  }
  return e;
}

export const owedBalance = (entries) => entries.reduce((s, e) => s + e.owed, 0);
export const codCollected = (entries, sinceTs) => entries.filter((e) => e.type === LEDGER.COD_COLLECTED && (!sinceTs || e.at >= sinceTs)).reduce((s, e) => s + e.amount, 0);

/** Admin settles a courier. Amount may be partial; cannot exceed what is owed. */
export function settle(entries, { courierId, amount, method, adminId }) {
  const owed = owedBalance(entries);
  if (!(amount > 0)) throw new HatlyError('INVALID_AMOUNT');
  if (amount > owed) throw new HatlyError('OVERPAYMENT', 'Amount exceeds balance owed', { owed });
  return { type: LEDGER.SETTLEMENT, courierId, amount, owed: -amount, method, adminId };
}

/** Compensation for a cancel after courier arrived at the shop: Hatly pays the courier, customer is charged on next order. */
export const cancelCompensationEntry = ({ orderId, courierId, amount }) =>
  amount > 0 ? [{ type: LEDGER.PLATFORM_CREDIT, orderId, courierId, amount, owed: -amount, memo: 'cancel compensation' }] : [];

/** Daily/weekly earnings for the courier app = payouts, not fees. */
export function earningsSummary(trips) {
  const fees = trips.reduce((s, t) => s + t.fee, 0);
  const net = trips.reduce((s, t) => s + t.courierPayout, 0);
  const commission = trips.reduce((s, t) => s + t.commission, 0);
  return { trips: trips.length, grossFees: fees, netEarnings: net, commissionOwed: commission };
}
export const isBlocked = (entries, rules = DEFAULT_RULES) => owedBalance(entries) >= rules.courierDebtLimit;
