'use client';
import { useProfile } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import { Page, Spinner } from '@/components/ui';
import { NotificationList } from '@/components/NotificationUI';

export default function Notifications() {
  const { t } = useI18n();
  const { session } = useProfile('customer');
  return (
    <Page title={t('notifications')} back="/c">
      {!session ? <Spinner label={t('loading')} /> : <NotificationList userId={session.user.id} linkFor={(n) => (n.order_id ? `/c/order/${n.order_id}` : '/c')} />}
    </Page>
  );
}
