import test from 'node:test';
import assert from 'node:assert/strict';
import * as H from '../src/index.js';

test('fee matches the design: 2.4km / medium / bicycle = 47', () => {
  const f = H.deliveryFee({ distanceKm: 2.4, tier: 'medium', vehicle: 'bicycle' });
  assert.equal(f.raw, 47.2);
  assert.equal(f.total, 47);
});
test('motorbike is +4 (51)', () => {
  assert.equal(H.deliveryFee({ distanceKm: 2.4, tier: 'medium', vehicle: 'motorbike' }).total, 51);
});
test('split 47 => payout 40 / commission 7 (admin simulator)', () => {
  const s = H.splitFee(47);
  assert.equal(s.courierPayout, 40); assert.equal(s.commission, 7);
});
test('minimum payout is topped up by Hatly', () => {
  const s = H.splitFee(26, {}); // 85% = 22 < 25
  assert.equal(s.courierPayout, 25); assert.equal(s.commission, 1);
  const t = H.splitFee(20);
  assert.equal(t.courierPayout, 25); assert.equal(t.commission, 0); assert.equal(t.platformSubsidy, 5);
});
test('deadhead bonus beyond 1.5 km is paid by Hatly', () => {
  const s = H.splitFee(47, { pickupKm: 3.5 });
  assert.equal(s.deadheadBonus, 4); assert.equal(s.courierPayout, 44); assert.equal(s.platformSubsidy, 4);
});
test('foot is NOT eligible for 2.4km medium; bicycle + motorbike are', () => {
  const e = H.eligibility({ distanceKm: 2.4, tier: 'medium' });
  assert.deepEqual(e.eligible, ['bicycle', 'motorbike']);
  assert.equal(e.rejected.foot, 'DISTANCE_TOO_LONG');
});
test('foot is eligible for 1.0km light', () => {
  assert.ok(H.eligibility({ distanceKm: 1, tier: 'light' }).eligible.includes('foot'));
});
test('heavy requires kg; 8.5kg heavy works for motorbike only (bicycle max 8)', () => {
  assert.throws(() => H.eligibility({ distanceKm: 3, tier: 'heavy' }), { code: 'WEIGHT_REQUIRED' });
  assert.deepEqual(H.eligibility({ distanceKm: 3.4, tier: 'heavy', kg: 8.5 }).eligible, ['motorbike']);
  assert.deepEqual(H.eligibility({ distanceKm: 3.4, tier: 'heavy', kg: 7 }).eligible, ['bicycle', 'motorbike']);
});
test('34kg is not serviceable (screen 05)', () => {
  assert.throws(() => H.quote({ distanceKm: 2.4, tier: 'xheavy', kg: 34 }), { code: 'NOT_SERVICEABLE_WEIGHT' });
});
test('too far and receipt cap', () => {
  assert.throws(() => H.quote({ distanceKm: 26, tier: 'light' }), { code: 'NOT_SERVICEABLE_DISTANCE' });
  assert.throws(() => H.quote({ distanceKm: 2, tier: 'light', estimatedReceipt: 2000 }), { code: 'RECEIPT_ESTIMATE_TOO_HIGH' });
});
test('quote returns options + recommended + cash due (287)', () => {
  const q = H.quote({ distanceKm: 2.4, tier: 'medium', estimatedReceipt: 240 });
  assert.equal(q.recommended, 'bicycle');
  assert.equal(q.options[0].cashDue, 287);
  assert.equal(q.options[1].total, 51);
});
test('re-approval only when fee goes up', () => {
  assert.equal(H.needsQuoteReapproval(47, 51), true);
  assert.equal(H.needsQuoteReapproval(51, 47), false);
});

test('receipt policy', () => {
  assert.deepEqual(H.checkReceipt({ estimate: 240, actual: 235 }).requiresApproval, false);
  assert.equal(H.checkReceipt({ estimate: 240, actual: 235 }).requiresPhoto, false);
  assert.equal(H.checkReceipt({ estimate: 240, actual: 400 }).requiresApproval, true);
  assert.equal(H.checkReceipt({ estimate: 240, actual: 300 }).requiresPhoto, true);
  assert.equal(H.checkReceipt({ estimate: 0, actual: 200 }).requiresApproval, true);
});
test('cancellation policy', () => {
  assert.equal(H.cancellationPolicy('ASSIGNED').customerFee, 0);
  assert.equal(H.cancellationPolicy('AT_SHOP').customerFee, 10);
  assert.equal(H.cancellationPolicy('ON_THE_WAY').allowed, false);
});
test('cash due: 235 + 47 = 282 (screens 13/18)', () => {
  assert.equal(H.cashDue({ receipt: 235, deliveryFee: 47 }), 282);
});
test('courier gating', () => {
  const c = { verification: 'active', online: true, hasActiveOrder: false };
  assert.equal(H.courierCanReceiveOffers(c, 100).ok, true);
  assert.equal(H.courierCanReceiveOffers(c, 500).code, 'SETTLE_BALANCE');
  assert.equal(H.courierCanReceiveOffers({ ...c, verification: 'suspended' }, 0).code, 'NOT_VERIFIED');
});

function happyPath() {
  let o = H.newOrder({ id: 'HTL-1', estimatedReceipt: 240 });
  o = H.transition(o, 'submit', 'customer');
  o = H.transition(o, 'request_courier', 'customer');
  o = H.transition(o, 'courier_accept', 'courier', { courierId: 'karim' });
  o = H.transition(o, 'courier_arrived', 'courier');
  return o;
}
test('happy path to DELIVERED', () => {
  let o = happyPath();
  o = H.transition(o, 'submit_receipt', 'courier', { amount: 235 });
  assert.equal(o.status, 'ON_THE_WAY');
  o = H.transition(o, 'deliver', 'courier');
  assert.equal(o.status, 'DELIVERED');
  assert.equal(o.history.length, 6);
});
test('actors and states are enforced', () => {
  const o = happyPath();
  assert.throws(() => H.transition(o, 'deliver', 'customer'), { code: 'ACTOR_NOT_ALLOWED' });
  assert.throws(() => H.transition(o, 'courier_accept', 'courier', {}), { code: 'INVALID_STATE' });
});
test('substitution flow and timeout resolves via system', () => {
  let o = happyPath();
  o = H.transition(o, 'propose_substitution', 'courier');
  assert.equal(o.status, 'SUBSTITUTION_PENDING');
  o = H.transition(o, 'resolve_substitution', 'system', { skipped: true });
  assert.equal(o.status, 'AT_SHOP');
});
test('receipt over tolerance needs customer approval; large receipt needs photo', () => {
  let o = happyPath();
  assert.throws(() => H.transition(o, 'submit_receipt', 'courier', { amount: 320 }), { code: 'RECEIPT_PHOTO_REQUIRED' });
  o = H.transition(o, 'submit_receipt', 'courier', { amount: 320, photoUrl: 'x' });
  assert.equal(o.status, 'RECEIPT_APPROVAL');
  assert.equal(H.transition(o, 'approve_receipt', 'customer').status, 'ON_THE_WAY');
  assert.equal(H.transition(o, 'reject_receipt', 'customer').status, 'AT_SHOP');
});
test('customer cancel: free before shop, 10 EGP at shop, blocked after purchase', () => {
  let o = H.newOrder({ id: 1 });
  o = H.transition(o, 'submit', 'customer');
  assert.equal(H.transition(o, 'customer_cancel', 'customer').cancel.customerFee, 0);
  const atShop = happyPath();
  const c = H.transition(atShop, 'customer_cancel', 'customer');
  assert.equal(c.cancel.customerFee, 10); assert.equal(c.cancel.courierCompensation, 10);
  const bought = H.transition(atShop, 'submit_receipt', 'courier', { amount: 235 });
  assert.throws(() => H.transition(bought, 'customer_cancel', 'customer'), { code: 'INVALID_STATE' });
});
test('courier cancel needs reason, goes to REASSIGNING then MATCHING; blocked after purchase', () => {
  const o = happyPath();
  assert.throws(() => H.transition(o, 'courier_cancel', 'courier', {}), { code: 'REASON_REQUIRED' });
  const r = H.transition(o, 'courier_cancel', 'courier', { reason: 'bike_broken' });
  assert.equal(r.status, 'REASSIGNING'); assert.equal(r.courierId, null);
  assert.equal(H.transition(r, 'reassign', 'system').status, 'MATCHING');
  assert.deepEqual(r.previousCouriers, ['karim']);
});
test('shop closed -> customer chooses new shop or cancels', () => {
  let o = H.transition(happyPath(), 'shop_closed', 'courier');
  assert.equal(o.status, 'SHOP_CLOSED_PENDING');
  assert.equal(H.transition(o, 'customer_cancel', 'customer').status, 'CANCELED');
  assert.equal(H.transition(o, 'change_shop', 'customer').status, 'MATCHING');
});
test('no-show requires 10 min + 2 calls', () => {
  let o = H.transition(happyPath(), 'submit_receipt', 'courier', { amount: 235 });
  o = H.transition(o, 'courier_at_dropoff', 'courier');
  assert.throws(() => H.transition(o, 'report_no_show', 'courier', { waitedMin: 4, callAttempts: 2 }), { code: 'WAIT_NOT_ELAPSED' });
  o = H.transition(o, 'report_no_show', 'courier', { waitedMin: 11, callAttempts: 2 });
  assert.equal(o.status, 'NO_SHOW_REVIEW');
  assert.equal(H.transition(o, 'resolve_no_show', 'admin', { outcome: 'failed' }).status, 'FAILED');
});
test('terminal orders are closed', () => {
  const o = H.transition(H.transition(H.newOrder({}), 'submit', 'customer'), 'customer_cancel', 'customer');
  assert.throws(() => H.transition(o, 'submit', 'customer'), { code: 'ORDER_CLOSED' });
});
test('available events for UI', () => {
  const o = happyPath();
  assert.ok(H.availableEvents(o, 'courier').includes('propose_substitution'));
  assert.ok(!H.availableEvents(o, 'customer').includes('deliver'));
});

test('ledger: courier keeps cash, owes only commission; settlement reduces it', () => {
  const split = H.splitFee(47);
  const entries = H.entriesForDelivery({ orderId: 1, courierId: 'k', receipt: 235, fee: 47, split });
  assert.equal(entries.find((e) => e.type === 'COD_COLLECTED').amount, 282);
  assert.equal(H.owedBalance(entries), 7);
  const s = H.settle(entries, { courierId: 'k', amount: 7, method: 'cash', adminId: 'a' });
  assert.equal(H.owedBalance([...entries, s]), 0);
  assert.throws(() => H.settle(entries, { courierId: 'k', amount: 50 }), { code: 'OVERPAYMENT' });
});
test('ledger: subsidy and cancel compensation reduce what courier owes; debt block', () => {
  const e = [
    ...H.entriesForDelivery({ orderId: 1, courierId: 'k', receipt: 100, fee: 20, split: H.splitFee(20) }),
    ...H.cancelCompensationEntry({ orderId: 2, courierId: 'k', amount: 10 }),
  ];
  assert.equal(H.owedBalance(e), -15); // subsidy 5 + compensation 10
  const big = Array.from({ length: 80 }, (_, i) => H.entriesForDelivery({ orderId: i, courierId: 'k', receipt: 0, fee: 47, split: H.splitFee(47) })).flat();
  assert.equal(H.isBlocked(big), true); // 80*7 = 560 >= 500
});
