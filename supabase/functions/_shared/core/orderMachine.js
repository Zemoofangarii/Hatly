import { HatlyError } from './pricing.js';
import { cancellationPolicy, checkReceipt } from './policies.js';
import { DEFAULT_RULES } from './rules.js';

export const STATUS = Object.freeze({
  DRAFT: 'DRAFT',
  MATCHING: 'MATCHING',                    // looking / customer choosing
  AWAITING_ACCEPTANCE: 'AWAITING_ACCEPTANCE',
  NO_COURIERS: 'NO_COURIERS',
  ASSIGNED: 'ASSIGNED',                    // courier heading to shop
  AT_SHOP: 'AT_SHOP',                      // buying
  SUBSTITUTION_PENDING: 'SUBSTITUTION_PENDING',
  SHOP_CLOSED_PENDING: 'SHOP_CLOSED_PENDING',
  RECEIPT_APPROVAL: 'RECEIPT_APPROVAL',    // receipt above tolerance
  ON_THE_WAY: 'ON_THE_WAY',
  AT_DROPOFF: 'AT_DROPOFF',                // courier arrived, waiting for customer
  NO_SHOW_REVIEW: 'NO_SHOW_REVIEW',        // admin/support decides
  REASSIGNING: 'REASSIGNING',
  DELIVERED: 'DELIVERED',
  CANCELED: 'CANCELED',
  FAILED: 'FAILED',                        // unresolved no-show / support-closed
});

export const TERMINAL = new Set(['DELIVERED', 'CANCELED', 'FAILED']);

// event -> { from[], to | fn(order,payload,rules), actors[], guard? }
const T = {
  submit:            { from: ['DRAFT'], to: 'MATCHING', actors: ['customer'] },
  request_courier:   { from: ['MATCHING'], to: 'AWAITING_ACCEPTANCE', actors: ['customer'] },
  withdraw_request:  { from: ['AWAITING_ACCEPTANCE'], to: 'MATCHING', actors: ['customer'] },
  courier_accept:    { from: ['AWAITING_ACCEPTANCE'], to: 'ASSIGNED', actors: ['courier'] },
  offer_declined:    { from: ['AWAITING_ACCEPTANCE'], to: 'MATCHING', actors: ['courier', 'system'] },
  offer_expired:     { from: ['AWAITING_ACCEPTANCE'], to: 'MATCHING', actors: ['system'] },
  no_couriers:       { from: ['MATCHING'], to: 'NO_COURIERS', actors: ['system'] },
  retry_search:      { from: ['NO_COURIERS'], to: 'MATCHING', actors: ['customer'] },

  courier_arrived:   { from: ['ASSIGNED'], to: 'AT_SHOP', actors: ['courier'] },
  shop_closed:       { from: ['ASSIGNED', 'AT_SHOP'], to: 'SHOP_CLOSED_PENDING', actors: ['courier'],
                       guard: (o) => (o.receipt ? 'ALREADY_PURCHASED' : true) },
  change_shop:       { from: ['SHOP_CLOSED_PENDING'], to: 'MATCHING', actors: ['customer'] }, // re-quote, same courier offered first
  propose_substitution: { from: ['AT_SHOP'], to: 'SUBSTITUTION_PENDING', actors: ['courier'] },
  resolve_substitution: { from: ['SUBSTITUTION_PENDING'], to: 'AT_SHOP', actors: ['customer', 'system'] }, // system = timeout => item skipped
  submit_receipt:    { from: ['AT_SHOP'], actors: ['courier'],
                       to: (o, p, rules) => {
                         const c = checkReceipt({ estimate: o.estimatedReceipt, actual: p.amount }, rules);
                         if (!c.ok) throw new HatlyError(c.code);
                         if (c.requiresPhoto && !p.photoUrl) throw new HatlyError('RECEIPT_PHOTO_REQUIRED');
                         return c.requiresApproval ? 'RECEIPT_APPROVAL' : 'ON_THE_WAY';
                       } },
  approve_receipt:   { from: ['RECEIPT_APPROVAL'], to: 'ON_THE_WAY', actors: ['customer', 'admin'] },
  reject_receipt:    { from: ['RECEIPT_APPROVAL'], to: 'AT_SHOP', actors: ['customer'] }, // courier re-checks / removes items
  courier_at_dropoff:{ from: ['ON_THE_WAY'], to: 'AT_DROPOFF', actors: ['courier'] },
  report_no_show:    { from: ['AT_DROPOFF'], to: 'NO_SHOW_REVIEW', actors: ['courier'],
                       guard: (o, p, r) => (p.waitedMin >= r.noShowWaitMin && p.callAttempts >= 2) || 'WAIT_NOT_ELAPSED' },
  deliver:           { from: ['ON_THE_WAY', 'AT_DROPOFF'], to: 'DELIVERED', actors: ['courier'] },
  resolve_no_show:   { from: ['NO_SHOW_REVIEW'], actors: ['admin'],
                       to: (o, p) => (p.outcome === 'delivered' ? 'DELIVERED' : 'FAILED') },

  courier_cancel:    { from: ['ASSIGNED', 'AT_SHOP', 'SUBSTITUTION_PENDING', 'SHOP_CLOSED_PENDING'], to: 'REASSIGNING', actors: ['courier'],
                       guard: (o, p) => (p.reason ? (o.receipt ? 'ALREADY_PURCHASED_CONTACT_SUPPORT' : true) : 'REASON_REQUIRED') },
  reassign:          { from: ['REASSIGNING'], to: 'MATCHING', actors: ['system', 'admin'] },
  admin_reassign:    { from: ['ASSIGNED', 'AT_SHOP', 'ON_THE_WAY'], to: 'REASSIGNING', actors: ['admin'] },

  customer_cancel:   { from: ['DRAFT', 'MATCHING', 'AWAITING_ACCEPTANCE', 'NO_COURIERS', 'ASSIGNED', 'AT_SHOP',
                              'SUBSTITUTION_PENDING', 'SHOP_CLOSED_PENDING', 'REASSIGNING'], to: 'CANCELED', actors: ['customer'],
                       guard: (o, p, r) => {
                         if (o.receipt) return 'PURCHASE_MADE';
                         const pol = cancellationPolicy(o.status === 'AT_SHOP' || o.status === 'SUBSTITUTION_PENDING' ? 'AT_SHOP' : o.status, r);
                         return pol.allowed || 'PURCHASE_MADE';
                       } },
  admin_cancel:      { from: [...Object.keys(STATUS)].filter((s) => !TERMINAL.has(s)), to: 'CANCELED', actors: ['admin'] },
  system_cancel:     { from: ['DRAFT', 'NO_COURIERS'], to: 'CANCELED', actors: ['system'] }, // abandoned
};

export function newOrder(fields = {}) {
  return { status: 'DRAFT', history: [], receipt: null, courierId: null, version: 0, ...fields };
}

export function canTransition(order, event, actor, payload = {}, rules = DEFAULT_RULES) {
  const t = T[event];
  if (!t) return { ok: false, code: 'UNKNOWN_EVENT' };
  if (TERMINAL.has(order.status)) return { ok: false, code: 'ORDER_CLOSED' };
  if (!t.actors.includes(actor)) return { ok: false, code: 'ACTOR_NOT_ALLOWED' };
  if (!t.from.includes(order.status)) return { ok: false, code: 'INVALID_STATE', from: order.status };
  if (t.guard) {
    const g = t.guard(order, payload, rules);
    if (g !== true && g !== undefined && g) return { ok: false, code: g };
  }
  return { ok: true };
}

/** Pure: returns a new order; never mutates. In Supabase this runs inside a Postgres function / Edge Function with a row lock. */
export function transition(order, event, actor, payload = {}, rules = DEFAULT_RULES, now = Date.now()) {
  const c = canTransition(order, event, actor, payload, rules);
  if (!c.ok) throw new HatlyError(c.code, `${event} not allowed`, { event, status: order.status });
  const t = T[event];
  const to = typeof t.to === 'function' ? t.to(order, payload, rules) : t.to;
  const next = { ...order, status: to, version: order.version + 1 };

  if (event === 'courier_accept') next.courierId = payload.courierId;
  if (event === 'courier_cancel' || event === 'admin_reassign') { next.previousCouriers = [...(order.previousCouriers || []), order.courierId]; next.courierId = null; }
  if (event === 'submit_receipt') next.receipt = { amount: payload.amount, photoUrl: payload.photoUrl || null };
  if (event === 'reject_receipt') next.receipt = null;
  if (event === 'customer_cancel') {
    const pol = cancellationPolicy(order.status === 'SUBSTITUTION_PENDING' ? 'AT_SHOP' : order.status, rules);
    next.cancel = { by: 'customer', customerFee: pol.customerFee || 0, courierCompensation: pol.courierCompensation || 0 };
  }
  if (event === 'admin_cancel') next.cancel = { by: 'admin', reason: payload.reason };
  next.history = [...order.history, { event, actor, from: order.status, to, at: now, payload }];
  return next;
}

/** Allowed next events for a UI (what buttons to show). */
export function availableEvents(order, actor, rules = DEFAULT_RULES) {
  return Object.keys(T).filter((e) => {
    const t = T[e];
    if (!t.actors.includes(actor) || !t.from.includes(order.status)) return false;
    try { return canTransition(order, e, actor, { waitedMin: 99, callAttempts: 9, reason: 'x', amount: 0 }, rules).ok; } catch { return false; }
  });
}
