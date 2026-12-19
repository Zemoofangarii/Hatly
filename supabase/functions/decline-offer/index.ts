// POST { order_id, reason? } — courier declines. In pool mode the order stays open for the others.
import { handler, need } from '../_shared/http.ts';

handler(async ({ body, user, userDb }) => {
  need(body.order_id, 400, 'INVALID_INPUT');
  const { error } = await userDb.rpc('apply_order_event', { p_order: body.order_id, p_event: 'offer_declined', p_payload: { reason: body.reason ?? null } });
  if (error) throw error;
  return { ok: true };
});
