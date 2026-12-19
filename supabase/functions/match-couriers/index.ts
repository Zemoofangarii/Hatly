// POST { order_id } → eligible, ranked couriers with their own fee & ETA (customer chooses one: request-courier).
import { handler, need, activeRules } from '../_shared/http.ts';
import { candidates } from '../_shared/matching.ts';

handler(async ({ body, user, db, userDb }) => {
  need(body.order_id, 400, 'INVALID_INPUT');
  const { data: order } = await userDb.from('orders').select('*').eq('id', body.order_id).single(); // RLS: only party
  need(order && order.customer_id === user.id, 404, 'ORDER_NOT_FOUND');
  need(['MATCHING', 'NO_COURIERS'].includes(order.status), 409, 'INVALID_STATE', { status: order.status });
  const rules = await activeRules(db);
  const list = await candidates(db, order, rules);
  return { order_id: order.id, quote_fee: order.quote_fee, couriers: list };
});
