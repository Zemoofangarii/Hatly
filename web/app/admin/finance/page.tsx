'use client';
import { useMemo, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { Money, Pill } from '@/components/ui';
import { Btn, fmtDT, Guard, isoDate, Kpi, namesFor, ok, PageHead, Pager, Panel, selCls, Table, TableState, Td, Th, useAdmin, useQuery, PAGE } from '@/components/admin/kit';
import { SettleModal } from '@/components/admin/SettleModal';
import { downloadCsv } from '@/components/admin/csv';

function weekStart() { const d = new Date(); const day = (d.getDay() + 6) % 7; d.setDate(d.getDate() - day); return isoDate(d); }
const sum = (a: any[], k: string) => a.reduce((s, r) => s + (r[k] ?? 0), 0);

export default function FinancePage() {
  const { t, locale } = useI18n(); const { hasRole } = useAdmin(); const canSettle = hasRole('finance');
  const [from, setFrom] = useState(weekStart()); const [to, setTo] = useState(isoDate(new Date())); const [setPage_, setSetPage] = useState(0);
  const [settle, setSettle] = useState<{ id: string; name: string; owed: number } | null>(null);
  const fromIso = new Date(from + 'T00:00:00').toISOString(), toIso = new Date(to + 'T23:59:59').toISOString();

  const stats = useQuery(async () => {
    const orders = await ok<any[]>(supabase.from('orders').select('id, zone_id, delivery_fee, commission, courier_payout, platform_subsidy, extra_fees, tip, cancel_fee, receipt_amount, code, delivered_at').eq('status', 'DELIVERED').gte('delivered_at', fromIso).lte('delivered_at', toIso).order('delivered_at', { ascending: false }).limit(5000));
    const zones = await ok<any[]>(supabase.from('zones').select('id, name_en, name_ar'));
    return { orders, zones };
  }, [fromIso, toIso]);
  const bal = useQuery(async () => {
    const rows = await ok<any[]>(supabase.from('courier_balances').select('courier_id, owed, cod_today'));
    const names = await namesFor(rows.map((r) => r.courier_id));
    const last = await ok<any[]>(supabase.from('courier_ledger').select('courier_id, at').eq('type', 'SETTLEMENT').order('at', { ascending: false }).limit(1000));
    const lastBy: Record<string, string> = {}; for (const l of last) lastBy[l.courier_id] ??= l.at;
    return rows.map((r) => ({ ...r, name: names[r.courier_id] ?? '—', last: lastBy[r.courier_id] ?? null })).sort((a, b) => b.owed - a.owed);
  }, [], 30000);
  const hist = useQuery(async () => {
    const { data, error, count } = await supabase.from('courier_ledger').select('*', { count: 'exact' }).eq('type', 'SETTLEMENT').gte('at', fromIso).lte('at', toIso).order('at', { ascending: false }).range(setPage_ * PAGE, setPage_ * PAGE + PAGE - 1);
    if (error) throw new Error(error.message);
    const names = await namesFor((data ?? []).flatMap((r: any) => [r.courier_id, r.created_by]));
    return { rows: (data ?? []) as any[], count: count ?? 0, names };
  }, [fromIso, toIso, setPage_]);

  const o = stats.data?.orders ?? [];
  const fees = sum(o, 'delivery_fee'), comm = sum(o, 'commission'), pay = sum(o, 'courier_payout'), sub = sum(o, 'platform_subsidy');
  const pending = (bal.data ?? []).reduce((s, r) => s + Math.max(r.owed, 0), 0);
  const zoneRows = useMemo(() => {
    const zn = Object.fromEntries((stats.data?.zones ?? []).map((z) => [z.id, locale === 'ar' ? z.name_ar : z.name_en]));
    const g: Record<string, { name: string; n: number; fees: number; comm: number; sub: number }> = {};
    for (const r of o) { const k = r.zone_id ?? 'all'; const x = (g[k] ??= { name: r.zone_id ? zn[r.zone_id] ?? '—' : t('a.allZones'), n: 0, fees: 0, comm: 0, sub: 0 }); x.n++; x.fees += r.delivery_fee ?? 0; x.comm += r.commission ?? 0; x.sub += r.platform_subsidy ?? 0; }
    return Object.values(g);
  }, [o, stats.data, locale, t]);
  const exportCsv = () => downloadCsv(`finance-${from}_${to}`, o.map((r) => ({ code: r.code, delivered_at: r.delivered_at, receipt: r.receipt_amount ?? '', delivery_fee: r.delivery_fee ?? 0, extra_fees: r.extra_fees, tip: r.tip, courier_payout: r.courier_payout ?? 0, commission: r.commission ?? 0, subsidy: r.platform_subsidy, hatly_revenue: (r.commission ?? 0) - (r.platform_subsidy ?? 0) })));

  return (
    <Guard section="finance">
      <PageHead title={t('a.nav.finance')} sub={t('a.financeSub')}
        right={<>
          <label className="flex items-center gap-1.5 text-xs text-muted">{t('a.from')}<input type="date" className={selCls} value={from} max={to} onChange={(e) => { setFrom(e.target.value); setSetPage(0); }} /></label>
          <label className="flex items-center gap-1.5 text-xs text-muted">{t('a.to')}<input type="date" className={selCls} value={to} min={from} onChange={(e) => { setTo(e.target.value); setSetPage(0); }} /></label>
          <Btn variant="secondary" onClick={exportCsv} disabled={!o.length}>⬇ {t('a.exportCsv')}</Btn>
        </>} />
      <div className="mb-6 grid grid-cols-6 gap-4">
        <Kpi label={t('a.f.fees')} value={<Money v={fees} />} sub={`${o.length} ${t('a.f.orders')}`} />
        <Kpi label={t('a.f.commission')} value={<Money v={comm} />} />
        <Kpi label={t('a.f.payouts')} value={<Money v={pay} />} />
        <Kpi label={t('a.f.subsidies')} value={<Money v={sub} />} tone={sub > 0 ? 'amber' : undefined} />
        <Kpi label={t('a.kpi.hatlyRevenue')} value={<Money v={comm - sub} />} sub={t('a.f.formula')} />
        <Kpi label={t('a.pendingCommission')} value={<Money v={pending} />} tone="amber" />
      </div>
      <div className="grid grid-cols-5 gap-5">
        <div className="col-span-3 space-y-3">
          <h2 className="font-bold">{t('a.f.balances')}</h2>
          <Table maxH="max-h-[420px]">
            <thead><tr><Th>{t('a.col.courier')}</Th><Th>{t('a.owed')}</Th><Th>{t('a.f.lastSettle')}</Th><Th /></tr></thead>
            <tbody>
              <TableState loading={bal.loading} error={bal.error} empty={!bal.data?.length} cols={4} onRetry={bal.reload} />
              {bal.data?.map((r) => (
                <tr key={r.courier_id}><Td className="font-semibold">{r.name}</Td><Td><Money v={r.owed} className={r.owed >= 500 ? 'font-bold text-danger' : 'font-semibold'} />{r.owed >= 500 && <Pill tone="red" className="ms-2">⛔</Pill>}</Td><Td className="text-xs text-muted">{fmtDT(r.last, locale)}</Td>
                  <Td>{canSettle && r.owed > 0 && <Btn variant="amber" onClick={() => setSettle({ id: r.courier_id, name: r.name, owed: r.owed })}>{t('a.settle')}</Btn>}</Td></tr>
              ))}
            </tbody>
          </Table>
        </div>
        <div className="col-span-2 space-y-3">
          <h2 className="font-bold">{t('a.f.zones')}</h2>
          <Table maxH="max-h-[420px]">
            <thead><tr><Th>{t('a.f.zone')}</Th><Th>{t('a.f.orders')}</Th><Th>{t('a.f.fees')}</Th><Th>{t('a.kpi.hatlyRevenue')}</Th></tr></thead>
            <tbody>
              <TableState loading={stats.loading} error={stats.error} empty={!zoneRows.length} cols={4} />
              {zoneRows.map((z) => <tr key={z.name}><Td className="font-semibold">{z.name}</Td><Td>{z.n}</Td><Td><Money v={z.fees} /></Td><Td><Money v={z.comm - z.sub} /></Td></tr>)}
            </tbody>
          </Table>
        </div>
      </div>
      <Panel className="mt-6" title={t('a.f.history')} pad={false}>
        <Table maxH="max-h-96">
          <thead><tr><Th>{t('a.col.date')}</Th><Th>{t('a.col.courier')}</Th><Th>{t('a.amount')}</Th><Th>{t('a.method')}</Th><Th>{t('a.memo')}</Th><Th>{t('a.f.by')}</Th></tr></thead>
          <tbody>
            <TableState loading={hist.loading} error={hist.error} empty={!hist.data?.rows.length} cols={6} />
            {hist.data?.rows.map((r) => <tr key={r.id}><Td className="whitespace-nowrap text-xs text-muted">{fmtDT(r.at, locale)}</Td><Td className="font-semibold">{hist.data!.names[r.courier_id] ?? '—'}</Td><Td><Money v={r.amount} /></Td><Td>{r.method}</Td><Td className="text-xs text-muted">{r.memo}</Td><Td className="text-xs">{r.created_by ? hist.data!.names[r.created_by] ?? '—' : '—'}</Td></tr>)}
          </tbody>
        </Table>
      </Panel>
      <div className="px-1"><Pager page={setPage_} total={hist.data?.count ?? 0} onPage={setSetPage} /></div>
      {settle && <SettleModal open onClose={() => setSettle(null)} courierId={settle.id} name={settle.name} owed={settle.owed} onDone={() => { bal.reload(); hist.reload(); }} />}
    </Guard>
  );
}
