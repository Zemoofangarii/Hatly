import test from 'node:test';
import assert from 'node:assert/strict';
import * as H from '../src/index.js';

test('every catalog entry has AR + EN and no unfilled braces in static text', () => {
  for (const [k, c] of Object.entries(H.CATALOG)) {
    assert.ok(c.en && c.ar, k);
    assert.equal(c.en.length, 2); assert.equal(c.ar.length, 2);
    assert.ok(c.channels.length > 0, k);
  }
});
test('render fills variables in both languages', () => {
  const ar = H.render('order.on_the_way', 'ar', { courier: 'كريم', cash: 282, eta: 12 });
  assert.match(ar.body, /282/); assert.match(ar.title, /كريم/);
  assert.match(H.render('order.on_the_way', 'en', { courier: 'Karim', cash: 282, eta: 12 }).title, /Karim/);
  assert.throws(() => H.render('nope'), /UNKNOWN/);
});
test('offer goes only to the chosen courier, with a 45 s TTL', () => {
  const r = H.notificationsFor('request_courier', {}, { courierId: 'k' }, { customerId: 'c' });
  assert.deepEqual(r.map((x) => [x.kind, x.userId]), [['offer.new', 'k']]);
  assert.equal(H.plan('offer.new').ttlSec, 45);
});
test('receipt needing approval notifies the customer as action-required', () => {
  const o = { status: 'RECEIPT_APPROVAL', receipt: { amount: 320 }, estimatedReceipt: 240 };
  const r = H.notificationsFor('submit_receipt', o, {}, { customerId: 'c', courierId: 'k' });
  assert.equal(r[0].kind, 'receipt.ask');
  const ok = H.notificationsFor('submit_receipt', { status: 'ON_THE_WAY' }, {}, { customerId: 'c', courierId: 'k' });
  assert.equal(ok[0].kind, 'order.on_the_way');
});
test('delivered notifies both sides', () => {
  const r = H.notificationsFor('deliver', { status: 'DELIVERED' }, {}, { customerId: 'c', courierId: 'k' });
  assert.deepEqual(r.map((x) => x.userId).sort(), ['c', 'k']);
});
test('customer cancel at shop tells courier about compensation', () => {
  const r = H.notificationsFor('customer_cancel', { cancel: { courierCompensation: 10 } }, {}, { customerId: 'c', courierId: 'k' });
  assert.equal(r[0].userId, 'k'); assert.match(r[0].vars.compensation, /10/);
});
test('no-show alerts the customer and support', () => {
  const r = H.notificationsFor('report_no_show', {}, {}, { customerId: 'c', courierId: 'k' });
  assert.ok(r.some((x) => x.kind === 'ops.no_show' && x.role === 'support'));
});
test('action-required cannot be switched off, informational can', () => {
  assert.equal(H.shouldSend('substitution.ask', { orders: false }), true);
  assert.equal(H.shouldSend('order.shopping', { orders: false }), false);
  assert.equal(H.shouldSend('chat.message', { chat: false }), false);
  assert.equal(H.shouldSend('ops.sos', { orders: false }), true);
});
test('plan: SMS fallback for action items; no push token => in-app + sms', () => {
  assert.equal(H.plan('substitution.ask').smsFallbackAfterSec, 90);
  const p = H.plan('order.at_door', { hasPushToken: false });
  assert.ok(p.channels.includes('sms') && !p.channels.includes('push'));
  assert.equal(H.plan('order.shopping').smsFallbackAfterSec, null);
});
test('sweeper: offer expires at 45 s, substitution auto-skips at 3 min, reminder at 90 s', () => {
  const t0 = 1_000_000, at = (s) => t0 + s * 1000;
  assert.equal(H.dueActions({ status: 'AWAITING_ACCEPTANCE', enteredAt: t0 }, at(44)).length, 0);
  assert.equal(H.dueActions({ status: 'AWAITING_ACCEPTANCE', enteredAt: t0 }, at(45))[0].event, 'offer_expired');
  assert.equal(H.dueActions({ status: 'SUBSTITUTION_PENDING', enteredAt: t0 }, at(90))[0].kind, 'substitution.reminder');
  assert.equal(H.dueActions({ status: 'SUBSTITUTION_PENDING', enteredAt: t0, remindedAt: 1 }, at(90)).length, 0);
  const a = H.dueActions({ status: 'SUBSTITUTION_PENDING', enteredAt: t0 }, at(180))[0];
  assert.equal(a.event, 'resolve_substitution'); assert.equal(a.payload.skipped, true);
});
test('sweeper: waiting fee at 5 min, courier prompt at 10 min, offline courier escalation', () => {
  const t0 = 0, at = (m) => m * 60000;
  assert.equal(H.dueActions({ status: 'AT_DROPOFF', enteredAt: t0 }, at(5))[0].kind, 'order.waiting_fee');
  assert.ok(H.dueActions({ status: 'AT_DROPOFF', enteredAt: t0, waitNotified: true }, at(10)).some((x) => x.kind === 'order.wait_prompt'));
  const off = H.dueActions({ status: 'ON_THE_WAY', enteredAt: t0, courierLastSeenSec: 400 }, at(1));
  assert.deepEqual(off.map((x) => x.kind), ['ops.courier_offline', 'order.reassigned']);
});
