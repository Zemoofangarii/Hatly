// POST { order_id, courier_id?, mode?: 'single'|'pool', accept_fee? }
// single: offer to one courier (45 s). pool: offer to every eligible courier (first to accept wins).
// If the courier's vehicle fee is HIGHER than the quote the customer last saw, the customer must re-approve (409 FEE_CHANGED → screen 10).
import { handler, need, HttpError, activeRules } from '../_shared/http.ts';
import { needsQuoteReapproval } from '../_shared/core/index.js';
import { candidates } from '../_shared/matching.ts';

handler(async ({ body, user, db, userDb }) => {
  const { order_id, courier_id, mode = 'single', accept_fee } = body;
  need(order_id && (mode === 'pool' || courier_id), 400, 'INVALID_INPUT');
  const { data: order } = await userDb.from('orders').select('*').eq('id', order_id).single();
  need(order && order.customer_id === user.id, 404, 'ORDER_NOT_FOUND');
  need(order.status === 'MATCHING', 409, 'INVALID_STATE', { status: order.status });
  need(!order.quote_expires_at || new Date(order.quote_expires_at) > new Date() || accept_fee, 409, 'QUOTE_EXPIRED');

  const rules = await activeRules(db);
  let list = await candidates(db, order, rules);
  list = mode === 'pool' ? list.slice(0, 10) : list.filter((c: any) => c.courier_id === courier_id);
  need(list.length > 0, 409, mode === 'pool' ? 'NO_COURIERS' : 'COURIER_UNAVAILABLE');

  // fee shown to the customer vs what this courier's vehicle costs now
  const seen = accept_fee ?? order.quote_fee;
  if (mode === 'single' && needsQuoteReapproval(seen, list[0].fee)) {
    throw new HttpError(409, 'FEE_CHANGED', { previous_fee: seen, new_fee: list[0].fee, vehicle: list[0].vehicle, courier_id: list[0].courier_id });
  }
  if (mode === 'pool') list = list.filter((c: any) => !needsQuoteReapproval(seen, c.fee)); // pool never exceeds the approved fee
  need(list.length > 0, 409, 'FEE_CHANGED', { previous_fee: seen });

  const expires = new Date(Date.now() + rules.offerTimeoutSec * 1000).toISOString();
  const { error } = await db.from('order_offers').insert(list.map((c: any) => ({
    order_id, courier_id: c.courier_id, vehicle: c.vehicle, quoted_fee: c.fee, eta_min: c.eta_min,
    pickup_km: c.pickup_km, bonus: c.bonus, is_pool: mode === 'pool', expires_at: expires,
  })));
  if (error) throw error;

  const { error: ee } = await userDb.rpc('apply_order_event', {
    p_order: order_id, p_event: 'request_courier', p_payload: { courierIds: list.map((c: any) => c.courier_id), mode },
  });
  if (ee) { await db.from('order_offers').update({ status: 'withdrawn' }).eq('order_id', order_id).eq('status', 'sent'); throw ee; }
  return { ok: true, offers: list.length, expires_at: expires };
});
