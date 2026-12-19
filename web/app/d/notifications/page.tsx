'use client';
import { useI18n } from '@/lib/i18n';
import { NotificationList } from '@/components/NotificationUI';
import { Page } from '@/components/ui';
import { useCourier } from '@/components/courier/ctx';
import { BottomNav } from '@/components/courier/Nav';

export default function Notifications() {
  const { t } = useI18n(); const c = useCourier();
  return (
    <Page title={t('notifications')} back="/d" footer={<BottomNav />}>
      <NotificationList userId={c.userId} linkFor={(n) => (n.order_id ? `/d/order/${n.order_id}` : /balance|debt|settle/i.test(n.kind) ? '/d/balance' : '/d')} />
    </Page>
  );
}
