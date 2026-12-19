// Non-order notifications: chat, issues, courier verification, ledger (settlement / debt).
import { admin, createNotifications, deliverPending } from '../_shared/notify.ts';

Deno.serve(async (req) => {
  if (req.headers.get('Authorization') !== `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`) return new Response('forbidden', { status: 403 });
  const { table, op, record: r, old } = await req.json();
  const db = admin();

  if (table === 'messages') {
    const { data: o } = await db.from('orders').select('customer_id, courier_id, code').eq('id', r.order_id).single();
    const to = r.sender_id === o.customer_id ? o.courier_id : o.customer_id;
    const { data: s } = await db.from('profiles').select('full_name').eq('id', r.sender_id).single();
    if (to) await createNotifications(db, [{ kind: 'chat.message', userId: to, vars: { sender: s?.full_name?.split(' ')[0] ?? 'Hatly', text: String(r.body).slice(0, 120) } }],
      { orderId: r.order_id, data: { screen: 'chat' } });
  }

  if (table === 'issues') {
    if (op === 'INSERT') {
      const { data: o } = await db.from('orders').select('code').eq('id', r.order_id).single();
      await createNotifications(db, [{ kind: 'ops.new_issue', role: 'support', vars: { code: o?.code, type: r.type } }], { orderId: r.order_id });
    } else if (old?.status !== r.status) {
      const labels: Record<string, string> = { in_review: 'We’re looking into it', resolved: 'Resolved', rejected: 'Closed' };
      await createNotifications(db, [{ kind: 'issue.update', userId: r.reporter_id, vars: { ticket: String(r.id).slice(0, 4), status: labels[r.status] ?? r.status } }], { orderId: r.order_id });
    }
  }

  if (table === 'couriers') {
    const { data: p } = await db.from('profiles').select('full_name').eq('id', r.id).single();
    if (op === 'INSERT' || (r.verification === 'pending_id' && old?.verification !== 'pending_id')) {
      await createNotifications(db, [{ kind: 'ops.new_courier', role: 'ops', vars: { name: p?.full_name } }]);
    }
    if (old?.verification !== r.verification) {
      const kind = ({ active: 'courier.approved', rejected: 'courier.rejected', suspended: 'courier.suspended' } as any)[r.verification];
      if (kind) await createNotifications(db, [{ kind, userId: r.id, vars: { reason: r.rejection_reason ?? r.suspension_reason ?? '' } }]);
    }
  }

  if (table === 'courier_ledger' && r.type === 'SETTLEMENT') {
    const { data: b } = await db.from('courier_balances').select('owed').eq('courier_id', r.courier_id).maybeSingle();
    await createNotifications(db, [{ kind: 'courier.settled', userId: r.courier_id, vars: { amount: r.amount, balance: b?.owed ?? 0 } }]);
  }

  await deliverPending(db);
  return new Response('ok');
});
