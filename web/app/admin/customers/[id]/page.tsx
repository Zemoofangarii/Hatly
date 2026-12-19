'use client';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { Banner, Money, Pill, Spinner, StatusPill } from '@/components/ui';
import type { Order } from '@/lib/types';
import { Avatar, Btn, ConfirmDialog, fmtD, fmtDT, Guard, Kpi, ok, PageHead, Pager, PAGE, Table, TableState, Td, Th, useAdmin, useQuery } from '@/components/admin/kit';

export default function CustomerDetail() {
  const { id } = useParams<{ id: string }>(); const router = useRouter(); const { t, locale } = useI18n(); const { hasRole } = useAdmin();
  const [page, setPage] = useState(0); const [confirm, setConfirm] = useState(false);
  const prof = useQuery(async () => (await ok<any[]>(supabase.from('profiles').select('id, full_name, blocked, created_at').eq('id', id)))[0] ?? null, [id]);
  const stats = useQuery(async () => {
    const os = await ok<any[]>(supabase.from('orders').select('status, receipt_amount, delivery_fee, extra_fees, tip').eq('customer_id', id).neq('status', 'DRAFT'));
    const done = os.filter((o) => o.status === 'DELIVERED');
    return { n: os.length, canceled: os.filter((o) => o.status === 'CANCELED' || o.status === 'FAILED').length, spent: done.reduce((a, o) => a + (o.receipt_amount ?? 0) + (o.delivery_fee ?? 0) + o.extra_fees + o.tip, 0) };
  }, [id]);
  const orders = useQuery(async () => {
    const { data, error, count } = await supabase.from('orders').select('*', { count: 'exact' }).eq('customer_id', id).neq('status', 'DRAFT').order('created_at', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new Error(error.message); return { rows: (data ?? []) as Order[], count: count ?? 0 };
  }, [id, page]);
  if (prof.loading) return <Spinner label={t('loading')} />;
  const p = prof.data; if (!p) return <Banner tone="red">{prof.error ?? t('a.notFound')}</Banner>;
  const s = stats.data;
  return (
    <Guard section="customers">
      <PageHead title={<span className="flex items-center gap-3"><button onClick={() => router.push('/admin/customers')} className="text-muted">{locale === 'ar' ? '→' : '←'}</button><Avatar name={p.full_name} />{p.full_name ?? '—'}</span>}
        sub={`${t('a.joined')} ${fmtD(p.created_at, locale)}`}
        right={<>{p.blocked && <Pill tone="red">{t('a.blocked')}</Pill>}{hasRole('ops', 'support') && <Btn variant={p.blocked ? 'primary' : 'danger'} onClick={() => setConfirm(true)}>{p.blocked ? t('a.unblock') : t('a.block')}</Btn>}</>} />
      <div className="mb-5 grid grid-cols-3 gap-4">
        <Kpi label={t('a.col.orders')} icon="🧾" value={s?.n ?? '…'} />
        <Kpi label={t('a.cancelRate')} icon="✖" value={s ? (s.n ? `${Math.round((s.canceled / s.n) * 100)}%` : '—') : '…'} />
        <Kpi label={t('a.totalSpent')} icon="💵" value={s ? <Money v={s.spent} /> : '…'} />
      </div>
      <Table>
        <thead><tr><Th>{t('a.col.order')}</Th><Th>{t('a.col.created')}</Th><Th>{t('a.col.route')}</Th><Th>{t('a.col.fee')}</Th><Th>{t('a.col.status')}</Th></tr></thead>
        <tbody>
          <TableState loading={orders.loading} error={orders.error} empty={!orders.data?.rows.length} cols={5} />
          {orders.data?.rows.map((o) => <tr key={o.id} onClick={() => router.push(`/admin/orders/${o.id}`)} className="cursor-pointer hover:bg-slate-50"><Td className="font-mono text-xs font-bold">{o.code}</Td><Td className="text-xs text-muted">{fmtDT(o.created_at, locale)}</Td><Td className="max-w-72 truncate text-muted">{o.pickup_label} → {o.dropoff_label}</Td><Td><Money v={o.delivery_fee ?? o.quote_fee} /></Td><Td><StatusPill status={o.status} /></Td></tr>)}
        </tbody>
      </Table>
      <Pager page={page} total={orders.data?.count ?? 0} onPage={setPage} />
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} danger={!p.blocked} title={p.blocked ? t('a.unblock') : t('a.block')} body={p.blocked ? t('a.unblockBody') : t('a.blockBody')}
        onConfirm={async () => { const { error } = await supabase.rpc('admin_set_blocked', { p_user: id, p_blocked: !p.blocked }); if (error) throw new Error(error.message.split('\n')[0]); prof.reload(); }} />
    </Guard>
  );
}
