'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { VEHICLE } from '@/lib/status';
import { Money, Pill, VehiclePill } from '@/components/ui';
import type { Vehicle } from '@/lib/types';
import { Avatar, VERIF_TONE, Guard, ok, PageHead, Pager, PAGE, SearchBox, selCls, Table, TableState, Tabs, Td, Th, useDebounced, useQuery, useRealtime } from '@/components/admin/kit';
import { CourierActions } from '@/components/admin/CourierActions';

type Tab = 'all' | 'pending';

export default function CouriersPage() {
  const { t } = useI18n();
  const [tab, setTab] = useState<Tab>('all'); const [vehicle, setVehicle] = useState(''); const [ver, setVer] = useState(''); const [search, setSearch] = useState(''); const [page, setPage] = useState(0);
  useEffect(() => { if (new URLSearchParams(location.search).get('tab') === 'pending') setTab('pending'); }, []);
  const qs = useDebounced(search.trim());
  const res = useQuery(async () => {
    let q: any = supabase.from('couriers').select('*, profile:profiles!inner(full_name, blocked)', { count: 'exact' }).order('trips_total', { ascending: false });
    if (tab === 'pending') q = q.eq('verification', 'pending_id'); else if (ver) q = q.eq('verification', ver);
    if (vehicle) q = q.eq('vehicle', vehicle);
    if (qs) q = q.ilike('profile.full_name', `%${qs.replace(/[%,()]/g, '')}%`);
    const { data, error, count } = await q.range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as any[];
    const bal = rows.length ? await ok<any[]>(supabase.from('courier_balances').select('courier_id, owed').in('courier_id', rows.map((r) => r.id))) : [];
    const owed = Object.fromEntries(bal.map((b) => [b.courier_id, b.owed as number]));
    const pending = (await supabase.from('couriers').select('id', { count: 'exact', head: true }).eq('verification', 'pending_id')).count ?? 0;
    return { rows, owed, count: count ?? 0, pending };
  }, [tab, vehicle, ver, qs, page], 20000);
  useRealtime(['couriers'], res.reload, 'couriers');
  const rows = res.data?.rows ?? []; const owedMap = res.data?.owed ?? {};
  const reset = (fn: () => void) => { fn(); setPage(0); };

  return (
    <Guard section="couriers">
      <PageHead title={t('a.nav.couriers')} sub={t('a.couriersSub')} />
      <Tabs tabs={[{ k: 'all' as Tab, label: t('a.tab.all') }, { k: 'pending' as Tab, label: t('a.pendingApprovals'), count: res.data?.pending ?? null }]} value={tab} onChange={(k) => reset(() => setTab(k))} />
      <div className="my-4 flex flex-wrap items-center gap-2">
        <SearchBox value={search} onChange={(v) => reset(() => setSearch(v))} placeholder={t('a.searchName')} />
        <select className={selCls} value={vehicle} onChange={(e) => reset(() => setVehicle(e.target.value))}><option value="">{t('a.allVehicles')}</option>{(Object.keys(VEHICLE) as Vehicle[]).map((v) => <option key={v} value={v}>{VEHICLE[v].icon} {t(`a.v.${v}`)}</option>)}</select>
        {tab === 'all' && <select className={selCls} value={ver} onChange={(e) => reset(() => setVer(e.target.value))}><option value="">{t('a.allVerif')}</option>{Object.keys(VERIF_TONE).map((v) => <option key={v} value={v}>{t(`a.ver.${v}`)}</option>)}</select>}
      </div>
      <Table>
        <thead><tr><Th>{t('a.col.name')}</Th><Th>{t('a.col.vehicle')}</Th><Th>{t('a.col.verification')}</Th><Th>{t('a.col.rating')}</Th><Th>{t('a.owed')}</Th><Th>{t('a.col.trips')}</Th><Th>{t('a.col.strikes')}</Th><Th>{t('a.col.actions')}</Th></tr></thead>
        <tbody>
          <TableState loading={res.loading} error={res.error} empty={!rows.length} cols={8} onRetry={res.reload} />
          {rows.map((c) => {
            const owed = owedMap[c.id] ?? 0; const name = c.profile?.full_name ?? '—';
            return (
              <tr key={c.id} className="hover:bg-slate-50">
                <Td><Link href={`/admin/couriers/${c.id}`} className="flex items-center gap-2.5 font-semibold hover:underline"><Avatar name={name} />{name}{c.online && <span title="online" className="h-2 w-2 rounded-full bg-brand-500" />}</Link></Td>
                <Td><VehiclePill v={c.vehicle} /></Td>
                <Td><Pill tone={VERIF_TONE[c.verification]}>{t(`a.ver.${c.verification}`)}</Pill></Td>
                <Td>{c.rating_avg ? `★ ${c.rating_avg}` : '—'}</Td>
                <Td><div className="font-semibold"><Money v={owed} /></div>{owed >= 500 && <Pill tone="red" className="mt-1">⛔ {t('a.blockedSettle')}</Pill>}</Td>
                <Td>{c.trips_total}</Td>
                <Td>{c.cancel_strikes > 0 ? <Pill tone={c.cancel_strikes >= 3 ? 'red' : 'amber'}>{c.cancel_strikes}</Pill> : 0}</Td>
                <Td><div className="flex items-center gap-1.5"><CourierActions id={c.id} name={name} verification={c.verification} owed={owed} onDone={res.reload} /><Link href={`/admin/couriers/${c.id}`} className="rounded-xl border border-line px-3 py-1.5 text-[13px] font-semibold hover:bg-slate-50">{t('a.view')}</Link></div></Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
      <Pager page={page} total={res.data?.count ?? 0} onPage={setPage} />
    </Guard>
  );
}
