'use client';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { ACTIVE, STATUS, VEHICLE } from '@/lib/status';
import { Money, StatusPill, VehiclePill } from '@/components/ui';
import type { Order, Status, Vehicle } from '@/lib/types';
import { age, Btn, fmtDT, Guard, namesFor, PageHead, Pager, SearchBox, selCls, Table, TableState, Tabs, Td, Th, useDebounced, useQuery, useRealtime, PAGE } from '@/components/admin/kit';
import { downloadCsv } from '@/components/admin/csv';

type Tab = 'active' | 'attention' | 'completed' | 'canceled' | 'all';
const ATTN_OR = (iso: string) => `status.in.(NO_COURIERS,NO_SHOW_REVIEW,RECEIPT_APPROVAL,REASSIGNING),and(status.eq.AWAITING_ACCEPTANCE,updated_at.lt.${iso})`;

export default function OrdersPage() {
  const { t, locale } = useI18n(); const router = useRouter();
  const [tab, setTab] = useState<Tab>('active'); const [status, setStatus] = useState<'' | Status>(''); const [vehicle, setVehicle] = useState<'' | Vehicle>('');
  const [from, setFrom] = useState(''); const [to, setTo] = useState(''); const [search, setSearch] = useState(''); const [page, setPage] = useState(0);
  const [exporting, setExporting] = useState(false);
  const qs = useDebounced(search.trim());

  const build = (sel: string, count?: boolean) => {
    let q: any = supabase.from('orders').select(sel, count ? { count: 'exact' } : undefined).order('created_at', { ascending: false });
    if (tab === 'active') q = q.in('status', ACTIVE);
    else if (tab === 'attention') q = q.or(ATTN_OR(new Date(Date.now() - 2 * 60000).toISOString()));
    else if (tab === 'completed') q = q.eq('status', 'DELIVERED');
    else if (tab === 'canceled') q = q.in('status', ['CANCELED', 'FAILED']);
    if (status) q = q.eq('status', status);
    if (vehicle) q = q.eq('vehicle', vehicle);
    if (from) q = q.gte('created_at', new Date(from + 'T00:00:00').toISOString());
    if (to) q = q.lte('created_at', new Date(to + 'T23:59:59').toISOString());
    if (qs) q = q.ilike('code', `%${qs.replace(/[%,()]/g, '')}%`);
    return q;
  };
  const res = useQuery(async () => {
    const { data, error, count } = await build('*', true).range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Order[];
    const names = await namesFor(rows.flatMap((o) => [o.customer_id, o.courier_id]));
    return { rows, count: count ?? 0, names };
  }, [tab, status, vehicle, from, to, qs, page], 15000);
  useRealtime(['orders'], res.reload, 'orders');
  const names = res.data?.names ?? {}; const rows = res.data?.rows ?? [];
  const reset = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(0); };

  const exportCsv = async () => {
    setExporting(true);
    try {
      const { data } = await build('*').range(0, 4999); const list = (data ?? []) as Order[];
      const nm = await namesFor(list.flatMap((o) => [o.customer_id, o.courier_id]));
      downloadCsv(`orders-${tab}`, list.map((o) => ({ code: o.code, created_at: o.created_at, status: o.status, customer: nm[o.customer_id] ?? '', courier: o.courier_id ? nm[o.courier_id] ?? '' : '', vehicle: o.vehicle ?? '', pickup: o.pickup_label, dropoff: o.dropoff_label, distance_km: o.distance_km, delivery_fee: o.delivery_fee ?? o.quote_fee ?? '', receipt: o.receipt_amount ?? '', courier_payout: o.courier_payout ?? '', commission: o.commission ?? '' })));
    } finally { setExporting(false); }
  };
  const tabs = useMemo(() => (['active', 'attention', 'completed', 'canceled', 'all'] as Tab[]).map((k) => ({ k, label: t(`a.tab.${k}`) })), [t]);
  const flags = (o: Order) => {
    const m = (Date.now() - new Date(o.updated_at).getTime()) / 60000; const f: string[] = [];
    if (o.status === 'AWAITING_ACCEPTANCE' && m > 2) f.push('⏳'); if (o.status === 'RECEIPT_APPROVAL') f.push('🧾'); if (o.status === 'NO_SHOW_REVIEW' || o.status === 'NO_COURIERS') f.push('⚠️');
    return f.join(' ');
  };

  return (
    <Guard section="orders">
      <PageHead title={t('a.nav.orders')} right={<Btn variant="secondary" onClick={exportCsv} loading={exporting}>⬇ {t('a.exportCsv')}</Btn>} />
      <Tabs tabs={tabs} value={tab} onChange={reset(setTab)} />
      <div className="my-4 flex flex-wrap items-center gap-2">
        <SearchBox value={search} onChange={reset(setSearch)} placeholder={t('a.searchCode')} />
        <select className={selCls} value={status} onChange={(e) => reset(setStatus)(e.target.value as any)}><option value="">{t('a.allStatuses')}</option>{(Object.keys(STATUS) as Status[]).filter((s) => s !== 'DRAFT').map((s) => <option key={s} value={s}>{locale === 'ar' ? STATUS[s].ar : STATUS[s].en}</option>)}</select>
        <select className={selCls} value={vehicle} onChange={(e) => reset(setVehicle)(e.target.value as any)}><option value="">{t('a.allVehicles')}</option>{(Object.keys(VEHICLE) as Vehicle[]).map((v) => <option key={v} value={v}>{VEHICLE[v].icon} {locale === 'ar' ? VEHICLE[v].ar : VEHICLE[v].en}</option>)}</select>
        <label className="flex items-center gap-1.5 text-xs text-muted">{t('a.from')}<input type="date" className={selCls} value={from} onChange={(e) => reset(setFrom)(e.target.value)} /></label>
        <label className="flex items-center gap-1.5 text-xs text-muted">{t('a.to')}<input type="date" className={selCls} value={to} onChange={(e) => reset(setTo)(e.target.value)} /></label>
      </div>
      <Table>
        <thead><tr><Th>{t('a.col.order')}</Th><Th>{t('a.col.created')}</Th><Th>{t('a.col.customer')}</Th><Th>{t('a.col.route')}</Th><Th>{t('a.col.courier')}</Th><Th>{t('a.col.vehicle')}</Th><Th>{t('a.col.fee')}</Th><Th>{t('a.col.status')}</Th><Th>{t('a.col.age')}</Th><Th /></tr></thead>
        <tbody>
          <TableState loading={res.loading} error={res.error} empty={!rows.length} cols={10} onRetry={res.reload} />
          {rows.map((o) => (
            <tr key={o.id} onClick={() => router.push(`/admin/orders/${o.id}`)} className="cursor-pointer hover:bg-slate-50">
              <Td className="font-mono text-xs font-bold">{o.code}</Td>
              <Td className="whitespace-nowrap text-xs text-muted">{fmtDT(o.created_at, locale)}</Td>
              <Td>{names[o.customer_id] ?? '—'}</Td>
              <Td className="max-w-56 truncate text-muted">{o.pickup_label} → {o.dropoff_label}</Td>
              <Td>{o.courier_id ? names[o.courier_id] ?? '—' : <span className="text-muted">—</span>}</Td>
              <Td><VehiclePill v={o.vehicle} /></Td>
              <Td className="whitespace-nowrap font-semibold"><Money v={o.delivery_fee ?? o.quote_fee} /></Td>
              <Td><StatusPill status={o.status} /></Td>
              <Td className="whitespace-nowrap text-xs text-muted">{age(o.created_at)}</Td>
              <Td>{flags(o)}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
      <Pager page={page} total={res.data?.count ?? 0} onPage={setPage} />
    </Guard>
  );
}
