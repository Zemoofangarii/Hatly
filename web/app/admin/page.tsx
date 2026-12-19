'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { TIER } from '@/lib/status';
import { Money, Pill, StatusPill, VehiclePill } from '@/components/ui';
import MapLazy from '@/components/MapLazy';
import { Kpi, Panel, PageHead, Table, TableState, Td, Th, useAdmin, useQuery, useRealtime, cx } from '@/components/admin/kit';
import { attention, useLiveOps, useMapPoints } from '@/components/admin/live';
import { AttentionList } from '@/components/admin/AttentionList';

interface Overview { active_orders: number; online_couriers: number; online_by_vehicle: Record<string, number>; order_value_today: number; delivery_fees_today: number; hatly_revenue_today: number; avg_delivery_min: number; pending_commission: number; pending_couriers: number; open_issues: number }
const TARGET_MIN = 28;

export default function AdminOverview() {
  const { t } = useI18n(); const router = useRouter(); const { hasRole } = useAdmin();
  const kpi = useQuery<Overview>(async () => { const { data, error } = await supabase.rpc('admin_overview'); if (error) throw new Error(error.message); return data as Overview; }, [], 15000);
  useRealtime(['orders', 'couriers', 'issues'], kpi.reload, 'ov');
  const live = useLiveOps();
  const orders = live.data?.orders ?? []; const couriers = live.data?.couriers ?? []; const names = live.data?.names ?? {};
  const points = useMapPoints(orders, couriers);
  const attn = useMemo(() => attention(orders, couriers), [orders, couriers]);
  const k = kpi.data; const bv = k?.online_by_vehicle ?? {};
  const shown = orders.slice(0, 10);

  return (
    <>
      <PageHead title={t('a.nav.overview')} sub={t('a.overviewSub')}
        right={hasRole('ops') && <Link href="/admin/pricing" className="rounded-xl border border-line bg-white px-3.5 py-2 text-sm font-semibold hover:bg-slate-50">🎚️ {t('a.editPricing')}</Link>} />
      {kpi.error && <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{t('a.loadError')}: {kpi.error}</div>}
      <div className="mb-6 grid grid-cols-4 gap-4">
        <Kpi label={t('a.kpi.active')} icon="🛍️" value={k ? k.active_orders : '…'} sub={k && `${k.open_issues} ${t('a.kpi.openIssues')}`} />
        <Kpi label={t('a.kpi.online')} icon="🏍️" value={k ? k.online_couriers : '…'} sub={`${t('a.v.foot')} ${bv.foot ?? 0} · ${t('a.v.bicycle')} ${bv.bicycle ?? 0} · ${t('a.v.motorbike')} ${bv.motorbike ?? 0}`} />
        <Kpi label={t('a.kpi.orderValue')} icon="💵" value={k ? <Money v={k.order_value_today} /> : '…'} sub={k && <>{t('a.kpi.hatlyRevenue')} <Money v={k.hatly_revenue_today} /> · {t('a.kpi.fees')} <Money v={k.delivery_fees_today} /></>} />
        <Kpi label={t('a.kpi.avgTime')} icon="⏱️" value={k ? `${k.avg_delivery_min}m` : '…'} sub={`${t('a.kpi.target')} < ${TARGET_MIN}m`} tone={k && k.avg_delivery_min > TARGET_MIN ? 'amber' : undefined} />
      </div>
      <div className="grid grid-cols-5 gap-5">
        <Panel className="col-span-2" title={t('a.liveMap')} right={<Link href="/admin/map" className="font-bold text-brand-700">{t('a.openFullMap')}</Link>} pad={false}>
          <div className="p-3"><MapLazy points={points} height={340} /></div>
        </Panel>
        <Panel className="col-span-3" title={t('a.liveOrders')} right={t('a.showingActive', { n: shown.length, total: orders.length })} pad={false}>
          <Table maxH="max-h-[420px]">
            <thead><tr><Th>{t('a.col.order')}</Th><Th>{t('a.col.customer')}</Th><Th>{t('a.col.pickup')}</Th><Th>{t('a.col.dist')}</Th><Th>{t('a.col.weight')}</Th><Th>{t('a.col.vehicle')}</Th><Th>{t('a.col.fee')}</Th><Th>{t('a.col.status')}</Th></tr></thead>
            <tbody>
              <TableState loading={live.loading} error={live.error} empty={!orders.length} cols={8} onRetry={live.reload} />
              {shown.map((o) => (
                <tr key={o.id} onClick={() => router.push(`/admin/orders/${o.id}`)} className="cursor-pointer hover:bg-slate-50">
                  <Td className="font-mono text-xs font-bold">{o.code}</Td>
                  <Td>{names[o.customer_id] ?? '—'}</Td>
                  <Td className="max-w-40 truncate text-muted">{o.pickup_label}</Td>
                  <Td className="whitespace-nowrap">{o.distance_km} {t('km')}</Td>
                  <Td><Pill>{TIER[o.tier].en}</Pill></Td>
                  <Td><VehiclePill v={o.vehicle} /></Td>
                  <Td className="whitespace-nowrap font-semibold"><Money v={o.delivery_fee ?? o.quote_fee} /></Td>
                  <Td><StatusPill status={o.status} /></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Panel>
      </div>
      <div className="mt-5 grid grid-cols-3 gap-5">
        <Panel className="col-span-2" title={`⚠️ ${t('a.needsAttention')}`} right={attn.length}><AttentionList items={attn} names={names} /></Panel>
        <Panel title={t('a.queues')}>
          <div className="space-y-2 text-sm">
            <Link href="/admin/couriers?tab=pending" className={cx('flex items-center justify-between rounded-xl border border-line px-4 py-3 hover:bg-slate-50')}><span>🪪 {t('a.pendingApprovals')}</span><b>{k?.pending_couriers ?? '…'}</b></Link>
            <Link href="/admin/issues" className="flex items-center justify-between rounded-xl border border-line px-4 py-3 hover:bg-slate-50"><span>🛟 {t('a.kpi.openIssues')}</span><b>{k?.open_issues ?? '…'}</b></Link>
            <Link href="/admin/finance" className="flex items-center justify-between rounded-xl border border-line px-4 py-3 hover:bg-slate-50"><span>💰 {t('a.pendingCommission')}</span><b><Money v={k?.pending_commission} /></b></Link>
          </div>
        </Panel>
      </div>
    </>
  );
}
