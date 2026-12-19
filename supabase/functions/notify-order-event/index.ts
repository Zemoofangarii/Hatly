// Called by the order_events trigger (pg_net). Builds the notifications for one order event.
import { admin, createNotifications, deliverPending } from '../_shared/notify.ts';
import { notificationsFor } from '../_shared/core/index.js';

Deno.serve(async (req) => {
  if (req.headers.get('Authorization') !== `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`) return new Response('forbidden', { status: 403 });
  const { order_id, event, payload } = await req.json();
  const db = admin();

  const { data: o } = await db.from('orders').select('*, customer:profiles!orders_customer_id_fkey(full_name), courier:profiles!orders_courier_id_fkey(full_name)').eq('id', order_id).single();
  if (!o) return new Response('no order', { status: 404 });

  const lastCourierId = o.previous_couriers?.at(-1);
  const km = Number(o.distance_km);
  const ctx = {
    customerId: o.customer_id, courierId: o.courier_id, previousCourierId: lastCourierId,
    shop: o.pickup_label, area: o.dropoff_label, km, payout: o.courier_payout,
    courierName: o.courier?.full_name?.split(' ')[0] ?? '', eta: Math.max(3, Math.round(km * 5)),
    cash: (o.receipt_amount ?? o.estimated_receipt) + (o.delivery_fee ?? 0) + (o.extra_fees ?? 0),
  };
  // `order` in core uses camelCase; map the fields the matrix reads
  const order = {
    code: o.code, status: o.status, estimatedReceipt: o.estimated_receipt,
    receipt: o.receipt_amount != null ? { amount: o.receipt_amount } : null,
    cancel: o.cancel_by ? { courierCompensation: o.cancel_fee } : null,
  };
  const items = notificationsFor(event, order, { ...payload, courierId: payload?.courierId }, ctx);

  // Status each action-required item is waiting on: once the order leaves it, SMS fallback is dropped.
  await createNotifications(db, items, { orderId: o.id, staleWhenLeaves: o.status, data: { screen: 'order', orderId: o.id } });
  await deliverPending(db);
  return new Response('ok');
});
