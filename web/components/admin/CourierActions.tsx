'use client';
import { useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { api } from '@/lib/api';
import { Btn, ConfirmDialog, useAdmin } from './kit';
import { SettleModal } from './SettleModal';

type Act = 'approve' | 'reject' | 'suspend' | 'reinstate';
/** Approve / Reject / Suspend / Reinstate / Settle buttons, with their dialogs. */
export function CourierActions({ id, name, verification, owed, onDone }: { id: string; name: string; verification: string; owed: number; onDone: () => void }) {
  const { t } = useI18n(); const { hasRole } = useAdmin();
  const [act, setAct] = useState<Act | null>(null); const [settle, setSettle] = useState(false);
  const canManage = hasRole('ops'); const canSettle = hasRole('finance');
  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
        {canManage && verification === 'pending_id' && <><Btn onClick={() => setAct('approve')}>{t('a.approve')}</Btn><Btn variant="secondary" className="!text-danger" onClick={() => setAct('reject')}>{t('a.reject')}</Btn></>}
        {canManage && verification === 'active' && <Btn variant="secondary" className="!text-danger" onClick={() => setAct('suspend')}>{t('a.suspend')}</Btn>}
        {canManage && verification === 'suspended' && <Btn variant="secondary" onClick={() => setAct('reinstate')}>{t('a.reinstate')}</Btn>}
        {canSettle && owed > 0 && <Btn variant="amber" onClick={() => setSettle(true)}>{t('a.settle')}</Btn>}
      </div>
      <ConfirmDialog open={!!act} onClose={() => setAct(null)} title={act ? `${t(`a.${act}`)} · ${name}` : ''} danger={act === 'reject' || act === 'suspend'}
        reason={act === 'reject' || act === 'suspend' ? 'required' : undefined} body={act === 'approve' ? t('a.approveBody') : act === 'reinstate' ? t('a.reinstateBody') : undefined}
        onConfirm={async (reason) => { await api.courierAction({ courier_id: id, action: act!, reason: reason || undefined }); onDone(); }} />
      {canSettle && <SettleModal open={settle} onClose={() => setSettle(false)} courierId={id} name={name} owed={owed} onDone={onDone} />}
    </>
  );
}
