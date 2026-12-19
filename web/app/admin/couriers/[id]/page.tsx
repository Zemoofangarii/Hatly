'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { Banner, Money, Pill, Row, Spinner, StatusPill, VehiclePill } from '@/components/ui';
import type { Order } from '@/lib/types';
import { Avatar, fmtDT, Guard, Kpi, ok, PageHead, Pager, PAGE, Panel, SignedImg, Table, TableState, Tabs, Td, Th, useQuery, VERIF_TONE } from '@/components/admin/kit';
import { CourierActions } from '@/components/admin/CourierActions';

type Tab = 'overview' | 'docs' | 'trips' | 'ledger';
export default function CourierProfile() {
  const { id } = useParams<{ id: string }>(); const router = useRouter();
  const { t, locale } = useI18n(); const [tab, setTab] = useState<Tab>('overview'); const [tripPage, setTripPage] = useState(0);
  const main = useQuery(async () => {
    const c = (await ok<any[]>(supabase.from('couriers').select('*, profile:profiles!inner(full_name, blocked, created_at)').eq('id', id)))[0];
    if (!c) throw new Error('NOT_FOUND');
    const bal = (await ok<any[]>(supabase.from('courier_balances').select('owed, cod_today').eq('courier_id', id)))[0];
    return { c, owed: (bal?.owed ?? 0) as number, codToday: (bal?.cod_today ?? 0) as number };
  }, [id]);
  const ledger = useQuery(async () => {
    const rows = await ok<any[]>(supabase.from('courier_ledger').select('*').eq('courier_id', id).order('at', { ascending: true }).order('id', { ascending: true }));
    let run = 0; return rows.map((r) => ({ ...r, running: (run += r.owed) })).reverse();
  }, [id, tab === 'ledger'], 0);
  const trips = useQuery(async () => {
    const { data, error, count } = await supabase.from('orders').select('*', { count: 'exact' }).eq('courier_id', id).order('created_at', { ascending: false }).range(tripPage * PAGE, tripPage * PAGE + PAGE - 1);
    if (error) throw new Error(error.message); return { rows: (data ?? []) as Order[], count: count ?? 0 };
  }, [id, tripPage]);
  const totals = useMemo(() => { const l = ledger.data ?? []; return { commission: l.filter((r) => r.type === 'COMMISSION').reduce((a, r) => a + r.amount, 0), settled: l.filter((r) => r.type === 'SETTLEMENT').reduce((a, r) => a + r.amount, 0) }; }, [ledger.data]);

  if (main.error) return <Banner tone="red">{main.error}</Banner>;
  if (!main.data) return <Spinner label={t('loading')} />;
  const { c, owed } = main.data; const name = c.profile?.full_name ?? '—';

  return (
    <Guard section="couriers">
      <PageHead title={<span className="flex items-center gap-3"><button onClick={() => router.push('/admin/couriers')} className="text-muted">{locale === 'ar' ? '→' : '←'}</button><Avatar name={name} />{name}</span>}
        sub={<span className="flex flex-wrap items-center gap-2"><VehiclePill v={c.vehicle} /><Pill tone={VERIF_TONE[c.verification]}>{t(`a.ver.${c.verification}`)}</Pill>{c.online && <Pill tone="green">● {t('a.online')}</Pill>}{c.profile?.blocked && <Pill tone="red">{t('a.blocked')}</Pill>}</span>}
        right={<CourierActions id={id} name={name} verification={c.verification} owed={owed} onDone={() => { main.reload(); ledger.reload(); }} />} />
      {owed >= 500 && <div className="mb-4"><Banner tone="red" title={`⛔ ${t('a.blockedSettle')}`}>{t('a.blockedSettleBody')}</Banner></div>}
      {c.rejection_reason && c.verification === 'rejected' && <div className="mb-4"><Banner tone="amber" title={t('a.rejectionReason')}>{c.rejection_reason}</Banner></div>}
      {c.suspension_reason && c.verification === 'suspended' && <div className="mb-4"><Banner tone="amber" title={t('a.suspensionReason')}>{c.suspension_reason}</Banner></div>}
      <Tabs tabs={(['overview', 'docs', 'trips', 'ledger'] as Tab[]).map((k) => ({ k, label: t(`a.ctab.${k}`) }))} value={tab} onChange={setTab} />
      <div className="mt-5">
        {tab === 'overview' && (
          <div className="grid grid-cols-4 gap-4">
            <Kpi label={t('a.col.rating')} icon="⭐" value={c.rating_avg ?? '—'} sub={`${c.rating_count} ${t('a.ratings')}`} />
            <Kpi label={t('a.col.trips')} icon="🛵" value={c.trips_total} />
            <Kpi label={t('a.owed')} icon="💰" value={<Money v={owed} />} tone={owed >= 500 ? 'red' : owed > 0 ? 'amber' : undefined} sub={`${t('a.codToday')} ${main.data.codToday}`} />
            <Kpi label={t('a.col.strikes')} icon="⚠️" value={c.cancel_strikes} tone={c.cancel_strikes >= 3 ? 'red' : undefined} />
          </div>
        )}
        {tab === 'docs' && (
          <div className="grid grid-cols-3 gap-5">
            {([['national_id_path', 'a.doc.id'], ['selfie_path', 'a.doc.selfie'], ['license_path', 'a.doc.license']] as const).map(([k, label]) => (
              <Panel key={k} title={t(label)}><SignedImg bucket="courier-docs" path={c[k]} alt={t(label)} className="max-h-96" /></Panel>
            ))}
            <div className="col-span-3 text-sm text-muted">{c.verification === 'pending_id' ? t('a.docsPendingHint') : t('a.docsReviewed')}</div>
          </div>
        )}
        {tab === 'trips' && (
          <>
            <Table>
              <thead><tr><Th>{t('a.col.order')}</Th><Th>{t('a.col.created')}</Th><Th>{t('a.col.route')}</Th><Th>{t('a.courierPayout')}</Th><Th>{t('a.commission')}</Th><Th>{t('a.col.status')}</Th></tr></thead>
              <tbody>
                <TableState loading={trips.loading} error={trips.error} empty={!trips.data?.rows.length} cols={6} />
                {trips.data?.rows.map((o) => (
                  <tr key={o.id} onClick={() => router.push(`/admin/orders/${o.id}`)} className="cursor-pointer hover:bg-slate-50">
                    <Td className="font-mono text-xs font-bold">{o.code}</Td><Td className="text-xs text-muted">{fmtDT(o.created_at, locale)}</Td>
                    <Td className="max-w-64 truncate text-muted">{o.pickup_label} → {o.dropoff_label}</Td><Td><Money v={o.courier_payout} /></Td><Td><Money v={o.commission} /></Td><Td><StatusPill status={o.status} /></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pager page={tripPage} total={trips.data?.count ?? 0} onPage={setTripPage} />
          </>
        )}
        {tab === 'ledger' && (
          <div className="grid grid-cols-[1fr_280px] gap-5">
            <Table>
              <thead><tr><Th>{t('a.col.date')}</Th><Th>{t('a.col.type')}</Th><Th>{t('a.amount')}</Th><Th>{t('a.owedDelta')}</Th><Th>{t('a.runningOwed')}</Th><Th>{t('a.col.order')}</Th><Th>{t('a.memo')}</Th></tr></thead>
              <tbody>
                <TableState loading={ledger.loading} error={ledger.error} empty={!ledger.data?.length} cols={7} />
                {ledger.data?.map((r) => (
                  <tr key={r.id}><Td className="whitespace-nowrap text-xs text-muted">{fmtDT(r.at, locale)}</Td><Td><Pill tone={r.type === 'SETTLEMENT' ? 'green' : r.type === 'COMMISSION' || r.type === 'COD_COLLECTED' ? 'amber' : 'gray'}>{r.type}</Pill></Td>
                    <Td><Money v={r.amount} /></Td><Td className={r.owed < 0 ? 'text-brand-700' : ''}>{r.owed > 0 ? '+' : ''}{r.owed}</Td><Td className="font-bold">{r.running}</Td>
                    <Td>{r.order_id ? <Link className="text-xs font-semibold text-brand-700" href={`/admin/orders/${r.order_id}`}>↗</Link> : '—'}</Td><Td className="max-w-48 truncate text-xs text-muted">{[r.method, r.memo].filter(Boolean).join(' · ')}</Td></tr>
                ))}
              </tbody>
            </Table>
            <Panel title={t('a.summary')}><Row label={t('a.owed')} value={<Money v={owed} />} strong /><Row label={t('a.totalCommission')} value={<Money v={totals.commission} />} /><Row label={t('a.totalSettled')} value={<Money v={totals.settled} />} /></Panel>
          </div>
        )}
      </div>
    </Guard>
  );
}
