// POST { courier_id, amount, method:'cash'|'instapay'|'wallet', reference?, note? } — finance admin records that a courier paid commission.
import { handler, need, HttpError } from '../_shared/http.ts';

handler(async ({ body, user, db }) => {
  const { courier_id, amount, method, reference, note } = body;
  need(courier_id && Number.isInteger(amount) && amount > 0 && ['cash', 'instapay', 'wallet'].includes(method), 400, 'INVALID_INPUT');

  const { data: me } = await db.from('profiles').select('role, admin_role, blocked').eq('id', user.id).single();
  need(me?.role === 'admin' && !me.blocked && ['super', 'finance'].includes(me.admin_role), 403, 'FORBIDDEN');

  const { data: bal } = await db.from('courier_balances').select('owed').eq('courier_id', courier_id).maybeSingle();
  const owed = bal?.owed ?? 0;
  if (amount > owed) throw new HttpError(422, 'OVERPAYMENT', { owed });

  // idempotency: same courier + reference can't be recorded twice
  if (reference) {
    const { data: dup } = await db.from('courier_ledger').select('id').eq('courier_id', courier_id).eq('type', 'SETTLEMENT').eq('memo', `ref:${reference}`).maybeSingle();
    need(!dup, 409, 'DUPLICATE_REFERENCE');
  }
  const { error } = await db.from('courier_ledger').insert({
    courier_id, type: 'SETTLEMENT', amount, owed: -amount, method, created_by: user.id, memo: reference ? `ref:${reference}` : (note ?? null),
  });
  if (error) throw error;
  await db.from('audit_log').insert({ actor_id: user.id, action: 'settle_balance', target: courier_id, diff: { amount, method, reference, note, before: owed, after: owed - amount } });
  return { ok: true, balance: owed - amount };
});
