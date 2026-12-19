'use client';
import { useMemo } from 'react';
import { useI18n } from '@/lib/i18n';
import { NotificationList } from '@/components/NotificationUI';
import { PageHead, Panel, useAdmin } from '@/components/admin/kit';
import { attention, useLiveOps } from '@/components/admin/live';
import { AttentionList } from '@/components/admin/AttentionList';

export default function AlertsPage() {
  const { t } = useI18n(); const { profile } = useAdmin();
  const live = useLiveOps();
  const attn = useMemo(() => attention(live.data?.orders ?? [], live.data?.couriers ?? []), [live.data]);
  return (
    <>
      <PageHead title={t('a.alerts')} sub={t('a.alertsSub')} />
      <div className="grid grid-cols-2 gap-5">
        <Panel title={`⚠️ ${t('a.needsAttention')}`} right={attn.length}><AttentionList items={attn} names={live.data?.names} /></Panel>
        <Panel title={`🔔 ${t('notifications')}`}>
          <NotificationList userId={profile.id} linkFor={(n) => (n.order_id ? `/admin/orders/${n.order_id}` : '/admin')} />
        </Panel>
      </div>
    </>
  );
}
