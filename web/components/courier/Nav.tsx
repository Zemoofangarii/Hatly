'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ReactNode } from 'react';
import { useI18n } from '@/lib/i18n';
import { Page } from '@/components/ui';
import { Bell } from '@/components/NotificationUI';
import { useCourier } from './ctx';

export function BottomNav() {
  const { t } = useI18n(); const path = usePathname(); const { activeOrder } = useCourier();
  const items = [
    { href: '/d', icon: '📡', label: t('d.navRadar'), on: path === '/d' },
    { href: activeOrder ? `/d/order/${activeOrder.id}` : '/d/active', icon: '🛵', label: t('d.navActive'), on: path.startsWith('/d/order') || path === '/d/active', dot: !!activeOrder },
    { href: '/d/earnings', icon: '💰', label: t('d.navEarnings'), on: path.startsWith('/d/earnings') || path.startsWith('/d/balance') || path.startsWith('/d/trip') },
  ];
  return (
    <nav className="-mx-4 -mt-3 flex border-0">
      {items.map((i) => (
        <Link key={i.href} href={i.href} className={`relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[13px] font-semibold ${i.on ? 'text-brand-800' : 'text-slate-500'}`}>
          <span className="text-xl leading-none">{i.icon}</span>{i.label}
          {i.dot && <span className="absolute end-1/3 top-2 h-2.5 w-2.5 rounded-full bg-danger" />}
        </Link>
      ))}
    </nav>
  );
}

export function HeaderActions() {
  const { userId } = useCourier();
  return (
    <div className="flex items-center gap-2">
      <Bell userId={userId} href="/d/notifications" />
      <Link href="/d/profile" aria-label="profile" className="grid h-10 w-10 place-items-center rounded-full border border-line bg-white text-lg">👤</Link>
    </div>
  );
}

/** Page with the courier bottom navigation. */
export function NavPage({ title, children, right, back }: { title: ReactNode; children: ReactNode; right?: ReactNode; back?: string }) {
  return <Page title={title} back={back} right={right ?? <HeaderActions />} footer={<BottomNav />}>{children}</Page>;
}
