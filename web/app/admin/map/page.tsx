'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { VEHICLE } from '@/lib/status';
import { Pill, StatusPill } from '@/components/ui';
import MapLazy from '@/components/MapLazy';
import { Guard, PageHead, Panel, selCls, age } from '@/components/admin/kit';
import { attention, useLiveOps, useMapPoints } from '@/components/admin/live';
import { AttentionList } from '@/components/admin/AttentionList';
import type { Status, Vehicle } from '@/lib/types';
import { STATUS } from '@/lib/status';

export default function LiveMapPage() {
  const { t, locale } = useI18n();
  const live = useLiveOps();
  const [vehicle, setVehicle] = useState<'' | Vehicle>(''); const [status, setStatus] = useState<'' | Status>('');
  const orders = useMemo(() => (live.data?.orders ?? []).filter((o) => (!status || o.status === status) && (!vehicle || o.vehicle === vehicle)), [live.data, status, vehicle]);
  const couriers = useMemo(() => (live.data?.couriers ?? []).filter((c) => !vehicle || c.vehicle === vehicle), [live.data, vehicle]);
  const points = useMapPoints(orders, couriers);
  const attn = useMemo(() => attention(live.data?.orders ?? [], live.data?.couriers ?? []), [live.data]);
  const names = live.data?.names ?? {};
  return (
    <Guard section="map">
      <PageHead title={t('a.nav.map')} sub={t('a.mapSub', { c: couriers.length, o: orders.length })}
        right={<>
          <select className={selCls} value={vehicle} onChange={(e) => setVehicle(e.target.value as any)}><option value="">{t('a.allVehicles')}</option>{(Object.keys(VEHICLE) as Vehicle[]).map((v) => <option key={v} value={v}>{VEHICLE[v].icon} {locale === 'ar' ? VEHICLE[v].ar : VEHICLE[v].en}</option>)}</select>
          <select className={selCls} value={status} onChange={(e) => setStatus(e.target.value as any)}><option value="">{t('a.allStatuses')}</option>{(Object.keys(STATUS) as Status[]).filter((s) => !['DRAFT', 'DELIVERED', 'CANCELED', 'FAILED'].includes(s)).map((s) => <option key={s} value={s}>{locale === 'ar' ? STATUS[s].ar : STATUS[s].en}</option>)}</select>
        </>} />
      <div className="grid grid-cols-4 gap-5">
        <div className="col-span-3">
          <MapLazy points={points} height={640} />
          <div className="mt-2 flex gap-4 text-xs text-muted"><span>🟠 {t('a.legend.shop')}</span><span>🟢 {t('a.legend.home')}</span><span>🏍️ {t('a.legend.courier')}</span></div>
        </div>
        <div className="space-y-5">
          <Panel title={`⚠️ ${t('a.needsAttention')}`} right={attn.length}><div className="max-h-72 overflow-y-auto"><AttentionList items={attn} names={names} /></div></Panel>
          <Panel title={t('a.couriersOnMap')} right={couriers.length}>
            <ul className="max-h-60 divide-y divide-line overflow-y-auto text-sm">
              {couriers.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2 py-2">
                  <Link href={`/admin/couriers/${c.id}`} className="min-w-0 truncate font-semibold hover:underline">{VEHICLE[c.vehicle].icon} {c.name}</Link>
                  {c.orderId ? <Link href={`/admin/orders/${c.orderId}`}><Pill tone="green">{t('a.onOrder')}</Pill></Link> : <Pill>{t('a.idle')}</Pill>}
                  <span className="text-xs text-muted">{age(c.updated_at)}</span>
                </li>
              ))}
              {!couriers.length && <li className="py-6 text-center text-muted">{t('a.noCouriersOnline')}</li>}
            </ul>
          </Panel>
          <Panel title={t('a.liveOrders')} right={orders.length}>
            <ul className="max-h-60 divide-y divide-line overflow-y-auto text-sm">
              {orders.map((o) => (
                <li key={o.id}><Link href={`/admin/orders/${o.id}`} className="flex items-center justify-between gap-2 py-2 hover:bg-slate-50"><span className="font-mono text-xs font-bold">{o.code}</span><StatusPill status={o.status} /></Link></li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </Guard>
  );
}
