'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { Pill } from '@/components/ui';
import { Avatar, fmtD, Guard, ok, PageHead, Pager, PAGE, SearchBox, Table, TableState, Td, Th, useDebounced, useQuery } from '@/components/admin/kit';

export default function CustomersPage() {
  const { t, locale } = useI18n(); const [search, setSearch] = useState(''); const [page, setPage] = useState(0); const qs = useDebounced(search.trim());
  const res = useQuery(async () => {
    let q: any = supabase.from('profiles').select('id, full_name, blocked, created_at', { count: 'exact' }).eq('role', 'customer').order('created_at', { ascending: false });
    if (qs) q = q.ilike('full_name', `%${qs.replace(/[%,()]/g, '')}%`);
    const { data, error, count } = await q.range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as any[];
    const os = rows.length ? await ok<any[]>(supabase.from('orders').select('customer_id, status').in('customer_id', rows.map((r) => r.id)).neq('status', 'DRAFT')) : [];
    const stat: Record<string, { n: number; canceled: number }> = {};
    for (const o of os) { const s = (stat[o.customer_id] ??= { n: 0, canceled: 0 }); s.n++; if (o.status === 'CANCELED' || o.status === 'FAILED') s.canceled++; }
    return { rows, stat, count: count ?? 0 };
  }, [qs, page]);
  return (
    <Guard section="customers">
      <PageHead title={t('a.nav.customers')} right={<SearchBox value={search} onChange={(v) => { setSearch(v); setPage(0); }} placeholder={t('a.searchName')} />} />
      <Table>
        <thead><tr><Th>{t('a.col.name')}</Th><Th>{t('a.col.orders')}</Th><Th>{t('a.cancelRate')}</Th><Th>{t('a.joined')}</Th><Th>{t('a.col.status')}</Th></tr></thead>
        <tbody>
          <TableState loading={res.loading} error={res.error} empty={!res.data?.rows.length} cols={5} onRetry={res.reload} />
          {res.data?.rows.map((c) => { const s = res.data!.stat[c.id] ?? { n: 0, canceled: 0 }; return (
            <tr key={c.id} className="hover:bg-slate-50">
              <Td><Link href={`/admin/customers/${c.id}`} className="flex items-center gap-2.5 font-semibold hover:underline"><Avatar name={c.full_name} />{c.full_name ?? '—'}</Link></Td>
              <Td>{s.n}</Td><Td>{s.n ? `${Math.round((s.canceled / s.n) * 100)}%` : '—'}</Td><Td className="text-xs text-muted">{fmtD(c.created_at, locale)}</Td>
              <Td>{c.blocked ? <Pill tone="red">{t('a.blocked')}</Pill> : <Pill tone="green">{t('a.activeStatus')}</Pill>}</Td>
            </tr>); })}
        </tbody>
      </Table>
      <Pager page={page} total={res.data?.count ?? 0} onPage={setPage} />
    </Guard>
  );
}
