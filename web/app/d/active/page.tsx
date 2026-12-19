'use client';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import Link from 'next/link';
import { useI18n } from '@/lib/i18n';
import { Button, Empty } from '@/components/ui';
import { useCourier } from '@/components/courier/ctx';
import { NavPage } from '@/components/courier/Nav';

/** "Active" tab: jumps to the order in progress (restored from the server), or explains there is none. */
export default function Active() {
  const { t } = useI18n(); const { activeOrder } = useCourier(); const router = useRouter();
  useEffect(() => { if (activeOrder) router.replace(`/d/order/${activeOrder.id}`); }, [activeOrder, router]);
  return (
    <NavPage title={t('d.navActive')}>
      <Empty icon="🛵" title={t('d.noActive')} body={t('d.noActiveBody')} />
      <Link href="/d"><Button>{t('d.backToRadar')}</Button></Link>
    </NavPage>
  );
}
