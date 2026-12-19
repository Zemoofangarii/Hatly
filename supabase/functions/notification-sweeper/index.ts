// Every 30 s (pg_cron): timers + delivery of scheduled fallbacks.
import { admin, createNotifications, deliverPending } from '../_shared/notify.ts';
import { dueActions, DEFAULT_RULES } from '../_shared/core/index.js';

Deno.serve(async (req) => {
  if (req.headers.get('Authorization') !== `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`) return new Response('forbidden', { status: 403 });
  const db = admin();
  const { data: rs } = await db.from('pricing_rule_sets').select('rules').eq('status', 'active').is('zone_id', null).single();
  const rules = rs?.rules ?? DEFAULT_RULES;

  const open = ['AWAITING_ACCEPTANCE','SUBSTITUTION_PENDING','RECEIPT_APPROVAL','AT_DROPOFF','NO_COURIERS','DRAFT','ASSIGNED','AT_SHOP','ON_THE_WAY'];
  const { data: orders } = await db.from('orders').select('id, code, status, customer_id, courier_id, updated_at').in('status', open);
  const now = Date.now();
  const log: unknown[] = [];

  for (const o of orders ?? []) {
    // when did it enter this status? last order_event
    const { data: ev } = await db.from('order_events').select('at').eq('order_id', o.id).order('at', { ascending: false }).limit(1).maybeSingle();
    const enteredAt = new Date(ev?.at ?? o.updated_at).getTime();
    let courierLastSeenSec = 0;
    if (o.courier_id) {
      const { data: loc } = await db.from('courier_locations').select('updated_at').eq('courier_id', o.courier_id).maybeSingle();
      courierLastSeenSec = loc ? (now - new Date(loc.updated_at).getTime()) / 1000 : 9999;
    }
    // reminder markers: were these already sent for this status entry?
    const { data: sent } = await db.from('notifications').select('kind').eq('order_id', o.id).gte('created_at', new Date(enteredAt).toISOString());
    const kinds = new Set((sent ?? []).map((s) => s.kind));
    const state = { status: o.status, enteredAt, courierLastSeenSec,
      remindedAt: kinds.has('substitution.reminder') || kinds.has('receipt.ask') ? 1 : 0,
      waitNotified: kinds.has('order.waiting_fee'), waitPrompted: kinds.has('order.wait_prompt') };

    for (const a of dueActions(state, now, rules)) {
      if (a.type === 'event') {
        const { error } = await db.rpc('apply_order_event', { p_order: o.id, p_event: a.event, p_payload: a.payload ?? {} });
        log.push({ order: o.code, event: a.event, error: error?.message });
      } else {
        const alreadyOps = a.role && kinds.has(a.kind);
        if (alreadyOps) continue;
        const to = a.to === 'customer' ? o.customer_id : a.to === 'courier' ? o.courier_id : undefined;
        if (!to && !a.role) continue;
        await createNotifications(db, [{ kind: a.kind, userId: to, role: a.role, vars: { code: o.code, ...(a.vars ?? {}) } }],
          { orderId: o.id, staleWhenLeaves: o.status });
        log.push({ order: o.code, notify: a.kind });
      }
    }
  }

  // Offer expiry also needs the order_offers row closed
  await db.from('order_offers').update({ status: 'expired' }).eq('status', 'sent').lt('expires_at', new Date().toISOString());

  // Courier debt warnings (80% of the limit) once per day, and block notice at the limit
  const { data: bal } = await db.from('courier_balances').select('courier_id, owed');
  for (const b of bal ?? []) {
    const limit = rules.courierDebtLimit;
    const kind = b.owed >= limit ? 'courier.debt_blocked' : b.owed >= limit * 0.8 ? 'courier.debt_warning' : null;
    if (!kind) continue;
    const { count } = await db.from('notifications').select('id', { count: 'exact', head: true })
      .eq('user_id', b.courier_id).eq('kind', kind).gte('created_at', new Date(now - 24 * 3600e3).toISOString());
    if (!count) await createNotifications(db, [{ kind, userId: b.courier_id, vars: { owed: b.owed, limit } }]);
  }

  await deliverPending(db);
  return Response.json({ processed: orders?.length ?? 0, log });
});
