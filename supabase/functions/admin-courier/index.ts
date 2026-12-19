// POST { courier_id, action:'approve'|'reject'|'suspend'|'reinstate', reason? } — ops admin. Writes audit_log; the couriers trigger sends the notification.
import { handler, need } from '../_shared/http.ts';

const NEXT: Record<string, string> = { approve: 'active', reject: 'rejected', suspend: 'suspended', reinstate: 'active' };

handler(async ({ body, user, db }) => {
  const { courier_id, action, reason } = body;
  need(courier_id && NEXT[action], 400, 'INVALID_INPUT');
  need(action === 'approve' || action === 'reinstate' || String(reason ?? '').trim(), 400, 'REASON_REQUIRED');

  const { data: me } = await db.from('profiles').select('role, admin_role, blocked').eq('id', user.id).single();
  need(me?.role === 'admin' && !me.blocked && ['super', 'ops'].includes(me.admin_role), 403, 'FORBIDDEN');

  const { data: c } = await db.from('couriers').select('verification').eq('id', courier_id).single();
  need(c, 404, 'COURIER_NOT_FOUND');
  need(action !== 'approve' || c.verification === 'pending_id', 409, 'INVALID_STATE', { status: c.verification });

  const patch: Record<string, unknown> = { verification: NEXT[action] };
  if (action === 'reject') patch.rejection_reason = reason;
  if (action === 'suspend') { patch.suspension_reason = reason; patch.online = false; }
  if (action === 'approve' || action === 'reinstate') { patch.rejection_reason = null; patch.suspension_reason = null; }
  const { error } = await db.from('couriers').update(patch).eq('id', courier_id);
  if (error) throw error;
  await db.from('audit_log').insert({ actor_id: user.id, action: `courier_${action}`, target: courier_id, diff: { from: c.verification, to: NEXT[action], reason } });
  return { ok: true };
});
