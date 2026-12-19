'use client';
import Link from 'next/link';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { VEHICLE } from '@/lib/status';
import { NotificationPrefs } from '@/components/NotificationUI';
import { Banner, Button, Card, LangToggle, Page, Row } from '@/components/ui';
import { useCourier } from '@/components/courier/ctx';
import { BottomNav } from '@/components/courier/Nav';

export default function Profile() {
  const { t, locale } = useI18n(); const c = useCourier(); const k = c.courier; const v = VEHICLE[k.vehicle];
  const strikes = k.cancel_strikes;
  return (
    <Page title={t('d.profileTitle')} back="/d" footer={<BottomNav />}>
      <Card className="flex items-center gap-3">
        <div className="grid h-16 w-16 place-items-center rounded-full bg-brand-100 text-3xl">{v.icon}</div>
        <div className="min-w-0 flex-1"><div className="truncate text-lg font-bold">{c.profile.full_name ?? '—'}</div><div className="text-sm text-muted">{locale === 'ar' ? v.ar : v.en}</div></div>
      </Card>
      <Card>
        <Row label={t('d.rating')} value={k.rating_avg ? `★ ${k.rating_avg} (${k.rating_count})` : '—'} />
        <Row label={t('d.totalTrips')} value={k.trips_total} />
        <Row label={t('d.strikes')} value={<span className={strikes >= 2 ? 'text-danger' : ''}>{strikes} / 3</span>} />
      </Card>
      {strikes >= 2 && <Banner tone="amber">{t('d.strikesWarn')}</Banner>}
      <Card className="space-y-1"><div className="font-bold">{t('d.vehicle')}</div><p className="text-[13px] text-muted">{t('d.vehicleChange')}</p></Card>
      <Card className="flex items-center justify-between"><span className="font-semibold">{t('language')}</span><LangToggle /></Card>
      <h2 className="pt-1 text-[15px] font-bold">{t('notifications')}</h2>
      <NotificationPrefs userId={c.userId} />
      <Link href="/d/balance"><Card className="flex items-center justify-between"><span className="font-semibold">{t('d.balanceTitle')}</span><span>›</span></Card></Link>
      <Button variant="secondary" onClick={async () => { if (k.online) await c.setOnline(false); await supabase.auth.signOut(); location.assign('/login'); }}>{t('logout')}</Button>
    </Page>
  );
}
