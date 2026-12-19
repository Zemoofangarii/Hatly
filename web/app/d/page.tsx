'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { PushPrimer } from '@/components/NotificationUI';
import { Banner, Button, Card, Money, Pill, StatusPill, VehiclePill } from '@/components/ui';
import { useCourier } from '@/components/courier/ctx';
import { NavPage } from '@/components/courier/Nav';
import { DeclineSheet, OfferCard, useOfferActions } from '@/components/courier/Offers';
import type { OfferRow } from '@/components/courier/ctx';
import { startOfDay } from '@/components/courier/util';

export default function Radar() {
  const { t } = useI18n();
  const c = useCourier(); const act = useOfferActions();
  const [today, setToday] = useState<number | null>(null);
  const [toggling, setToggling] = useState(false);
  const [declining, setDeclining] = useState<OfferRow | null>(null);

  useEffect(() => {
    supabase.from('orders').select('courier_payout').eq('courier_id', c.userId).eq('status', 'DELIVERED').gte('delivered_at', startOfDay().toISOString())
      .then(({ data }) => setToday((data ?? []).reduce((s, r: any) => s + (r.courier_payout ?? 0), 0)));
  }, [c.userId, c.activeOrder?.id]);

  const online = c.courier.online;
  const toggle = async () => { setToggling(true); try { await c.setOnline(!online); } finally { setToggling(false); } };
  const direct = c.incoming.filter((o) => !o.is_pool);
  const pool = c.incoming.filter((o) => o.is_pool);
  const gpsBad = c.gps === 'denied' || c.gps === 'unavailable';

  return (
    <NavPage title={t('d.radarTitle')}>
      <PushPrimer courier userId={c.userId} />
      <Card className="flex items-center gap-3">
        <button onClick={toggle} disabled={toggling || (c.blocked && !online)} aria-pressed={online} aria-label={t('d.onlineToggle')}
          className={`h-9 w-16 shrink-0 rounded-full p-1 transition disabled:opacity-40 ${online ? 'bg-brand-600' : 'bg-slate-300'}`}>
          <span className={`block h-7 w-7 rounded-full bg-white shadow transition ${online ? 'translate-x-7 rtl:-translate-x-7' : ''}`} />
        </button>
        <div className="min-w-0 flex-1"><div className="font-bold">{online ? t('d.online') : t('d.offline')}</div><div className="mt-0.5"><VehiclePill v={c.courier.vehicle} /></div></div>
        <div className="text-end"><div className="text-[13px] text-muted">{t('d.todayNet')}</div><Money v={today ?? 0} className="text-lg font-bold text-brand-800" /></div>
      </Card>

      {c.activeOrder && (
        <Card tone="brand" className="space-y-2">
          <div className="flex items-center justify-between"><div className="font-bold">{t('d.resumeOrder')}</div><StatusPill status={c.activeOrder.status} /></div>
          <div className="text-sm"><span dir="ltr" className="text-muted">#{c.activeOrder.code}</span> · {c.activeOrder.pickup_label} → {c.activeOrder.dropoff_label}</div>
          <Link href={`/d/order/${c.activeOrder.id}`}><Button>{t('d.resume')}</Button></Link>
        </Card>
      )}

      {c.blocked && (
        <Banner tone="red" title={t('d.blockedTitle')}>
          {t('d.blockedBody', { n: c.owed })}
          <Link href="/d/balance" className="mt-2 block font-bold underline">{t('d.howToPay')}</Link>
        </Banner>
      )}

      {gpsBad && (
        <Banner tone="amber" title={c.gps === 'denied' ? t('d.gpsDeniedTitle') : t('d.gpsOffTitle')}>
          <p>{c.gps === 'denied' ? t('d.gpsDeniedBody') : t('d.gpsOffBody')}</p>
          <div className="mt-3 flex gap-2"><Button variant="amber" onClick={toggle} loading={toggling}>{t('d.gpsRetry')}</Button>{online && <Button variant="secondary" onClick={() => c.setOnline(false)}>{t('d.goOffline')}</Button>}</div>
        </Banner>
      )}
      {online && c.gps === 'waiting' && <Banner tone="gray">📍 {t('d.gpsWaiting')}</Banner>}
      {act.err && <Banner tone="red">{act.err}</Banner>}

      {!online && !c.blocked && !c.activeOrder && (
        <div className="grid place-items-center gap-2 py-10 text-center"><div className="text-5xl">😴</div><div className="font-bold">{t('d.offlineTitle')}</div><p className="max-w-64 text-sm text-muted">{t('d.offlineBody')}</p>
          <Button className="mt-2 !w-56" onClick={toggle} loading={toggling}>{t('d.goOnline')}</Button></div>
      )}

      {online && !c.blocked && (
        <>
          {c.activeOrder && <Banner tone="gray">{t('d.oneAtATime')}</Banner>}
          {direct.length > 0 && <Section title={t('d.forMe')} count={direct.length} />}
          {direct.map((o) => <OfferCard key={o.id} offer={o} busy={act.busy === o.id} disabled={!!c.activeOrder} onAccept={() => act.accept(o)} onDecline={() => setDeclining(o)} />)}
          {pool.length > 0 && <Section title={t('d.pool')} count={pool.length} hint={t('d.poolHint')} />}
          {pool.map((o) => <OfferCard key={o.id} offer={o} busy={act.busy === o.id} disabled={!!c.activeOrder} onAccept={() => act.accept(o)} onDecline={() => setDeclining(o)} />)}
          {!c.incoming.length && !c.activeOrder && !gpsBad && (
            <div className="grid place-items-center gap-2 py-12 text-center"><span className="h-10 w-10 animate-pulse rounded-full bg-brand-200" /><div className="font-bold">{t('d.waitingRequests')}</div><p className="max-w-64 text-sm text-muted">{t('d.waitingBody')}</p></div>
          )}
        </>
      )}
      <DeclineSheet open={!!declining} onClose={() => setDeclining(null)} onPick={async (r) => { const o = declining!; setDeclining(null); await act.decline(o, r); }} />
    </NavPage>
  );
}

function Section({ title, count, hint }: { title: string; count: number; hint?: string }) {
  return <div className="pt-1"><div className="flex items-center justify-between"><h2 className="text-[15px] font-bold">{title}</h2><Pill tone="gray">{count}</Pill></div>{hint && <p className="text-[13px] text-muted">{hint}</p>}</div>;
}
