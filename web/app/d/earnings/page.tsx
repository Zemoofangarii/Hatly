'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { TIER } from '@/lib/status';
import { Banner, Card, Empty, Money, Spinner } from '@/components/ui';
import { useCourier } from '@/components/courier/ctx';
import { NavPage } from '@/components/courier/Nav';
import { fmtDay, fmtTime, startOfDay } from '@/components/courier/util';

interface Trip { id: string; pickup_label: string; dropoff_label: string; delivery_fee: number; courier_payout: number; commission: number; tier: keyof typeof TIER; distance_km: number; delivered_at: string }

export default function Earnings() {
  const { t, locale } = useI18n(); const c = useCourier();
  const [range, setRange] = useState<'day' | 'week'>('day');
  const [trips, setTrips] = useState<Trip[] | null>(null); const [err, setErr] = useState(false);
  useEffect(() => {
    setTrips(null); setErr(false);
    const since = startOfDay(); if (range === 'week') since.setDate(since.getDate() - 6);
    supabase.from('orders').select('id,pickup_label,dropoff_label,delivery_fee,courier_payout,commission,tier,distance_km,delivered_at').eq('courier_id', c.userId).eq('status', 'DELIVERED')
      .gte('delivered_at', since.toISOString()).order('delivered_at', { ascending: false })
      .then(({ data, error }) => { if (error) setErr(true); else setTrips((data ?? []) as Trip[]); });
  }, [range, c.userId]);

  const net = (trips ?? []).reduce((s, x) => s + (x.courier_payout ?? 0), 0);
  const days = useMemo(() => {
    const out: { d: Date; key: string; sum: number; list: Trip[] }[] = [];
    for (let i = 6; i >= 0; i--) { const d = startOfDay(); d.setDate(d.getDate() - i); out.push({ d, key: d.toDateString(), sum: 0, list: [] }); }
    (trips ?? []).forEach((x) => { const k = new Date(x.delivered_at).toDateString(); const slot = out.find((o) => o.key === k); if (slot) { slot.sum += x.courier_payout ?? 0; slot.list.push(x); } });
    return out;
  }, [trips]);
  const max = Math.max(1, ...days.map((d) => d.sum));

  const Row = ({ x }: { x: Trip }) => (
    <Link href={`/d/trip/${x.id}`} className="flex min-h-14 items-center gap-3 px-4 py-3">
      <div className="min-w-0 flex-1"><div className="truncate font-bold">{x.pickup_label} → {x.dropoff_label}</div><div className="text-[13px] text-muted">{x.distance_km} {t('km')} · {locale === 'ar' ? TIER[x.tier].ar : TIER[x.tier].en} · {fmtTime(x.delivered_at, locale)}</div></div>
      <span className="font-bold text-brand-700">+{x.courier_payout} {t('egp')}</span>
    </Link>
  );

  return (
    <NavPage title={t('d.earningsTitle')} right={
      <div className="flex rounded-full bg-slate-100 p-1">{(['day', 'week'] as const).map((k) => <button key={k} onClick={() => setRange(k)} className={`min-h-9 rounded-full px-3 text-[13px] font-bold ${range === k ? 'bg-brand-800 text-white' : 'text-slate-600'}`}>{k === 'day' ? t('d.daily') : t('d.weekly')}</button>)}</div>}>
      <div className="rounded-2xl bg-brand-800 p-5 text-white">
        <div className="flex items-center justify-between text-sm"><span>{range === 'day' ? t('d.todayNet') : t('d.weekNet')}</span><span className="rounded-full bg-white/15 px-2.5 py-1 text-[13px] font-semibold">★ {c.courier.rating_avg ?? '—'} {t('d.rating')}</span></div>
        <div className="mt-1 text-4xl font-extrabold">{net.toLocaleString('en-US')} <span className="text-xl">{t('egp')}</span></div>
        <div className="mt-1 text-sm text-white/80">{t('d.completedTrips', { n: trips?.length ?? 0 })}{trips && trips.length > 0 && ` · ${t('d.avgTrip', { n: Math.round(net / trips.length) })}`}</div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Card><div className="text-[13px] font-semibold text-muted">{t('d.cashCollectedInfo')}</div><Money v={c.codToday} className="text-xl font-bold" /><div className="text-[13px] text-muted">{t('d.cashToday')}</div></Card>
        <Link href="/d/balance"><Card tone="amber" className="h-full"><div className="text-[13px] font-semibold text-amber-900">{t('d.owedToHatly')}</div><Money v={c.owed} className="text-xl font-bold" /><div className="text-[13px] text-amber-900">{t('d.commissionNote', { n: Math.round(c.rules.commissionRate * 100) })}</div></Card></Link>
      </div>

      {range === 'week' && trips && (
        <Card><div className="flex h-36 items-end gap-2">{days.map((d) => (
          <div key={d.key} className="flex flex-1 flex-col items-center justify-end gap-1">
            <span className="text-[13px] font-semibold">{d.sum || ''}</span>
            <div className="w-full rounded-t-lg bg-brand-600" style={{ height: `${Math.max(d.sum ? 6 : 2, (d.sum / max) * 90)}px`, opacity: d.sum ? 1 : 0.25 }} />
            <span className="text-[13px] text-muted">{fmtDay(d.d, locale)}</span>
          </div>))}</div></Card>
      )}

      <h2 className="pt-1 text-[15px] font-bold">{t('d.recentTrips')}</h2>
      {err && <Banner tone="red">{t('d.loadFailed')}</Banner>}
      {!trips && !err && <Spinner label={t('loading')} />}
      {trips && trips.length === 0 && <Empty icon="🧾" title={t('d.noTrips')} body={t('d.noTripsBody')} />}
      {trips && trips.length > 0 && range === 'day' && <Card className="divide-y divide-line !p-0">{trips.map((x) => <Row key={x.id} x={x} />)}</Card>}
      {trips && range === 'week' && days.slice().reverse().filter((d) => d.list.length).map((d) => (
        <div key={d.key} className="space-y-1"><div className="flex justify-between px-1 text-[13px] font-semibold text-muted"><span>{fmtDay(d.d, locale, { weekday: 'long', day: 'numeric', month: 'short' })}</span><span>+{d.sum} {t('egp')}</span></div>
          <Card className="divide-y divide-line !p-0">{d.list.map((x) => <Row key={x.id} x={x} />)}</Card></div>
      ))}
    </NavPage>
  );
}
