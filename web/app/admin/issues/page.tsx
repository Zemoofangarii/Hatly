'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { errText } from '@/lib/api';
import { Banner, Field, Input, Pill, Select, Textarea } from '@/components/ui';
import { ageMin, age, Btn, fmtDT, Guard, namesFor, ok, PageHead, Pager, PAGE, SignedImg, Table, TableState, Tabs, Td, Th, useAdmin, useQuery, useRealtime } from '@/components/admin/kit';

type Tab = 'open' | 'in_review' | 'resolved';
const sla = (iso: string) => { const h = ageMin(iso) / 60; return h < 2 ? 'green' : h < 8 ? 'amber' : 'red'; } ;

export default function IssuesPage() {
  const { t, locale } = useI18n(); const { hasRole, profile } = useAdmin(); const canEdit = hasRole('support');
  const [tab, setTab] = useState<Tab>('open'); const [page, setPage] = useState(0); const [sel, setSel] = useState<any>(null); const [orderFilter, setOrderFilter] = useState<string | null>(null);
  useEffect(() => { setOrderFilter(new URLSearchParams(location.search).get('order')); }, []);
  const res = useQuery(async () => {
    let q: any = supabase.from('issues').select('*', { count: 'exact' }).order('created_at', { ascending: tab !== 'resolved' });
    q = tab === 'resolved' ? q.in('status', ['resolved', 'rejected']) : q.eq('status', tab);
    if (orderFilter) q = q.eq('order_id', orderFilter);
    const { data, error, count } = await q.range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as any[];
    const orders = rows.length ? await ok<any[]>(supabase.from('orders').select('id, code').in('id', rows.map((r) => r.order_id))) : [];
    const names = await namesFor(rows.map((r) => r.reporter_id));
    return { rows, count: count ?? 0, codes: Object.fromEntries(orders.map((o) => [o.id, o.code])), names };
  }, [tab, page, orderFilter], 20000);
  useRealtime(['issues'], res.reload, 'issues');
  const d = res.data;

  return (
    <Guard section="issues">
      <PageHead title={t('a.nav.issues')} sub={orderFilter ? <button className="font-bold text-brand-700" onClick={() => setOrderFilter(null)}>✕ {t('a.clearOrderFilter')}</button> : t('a.issuesSub')} />
      <Tabs tabs={(['open', 'in_review', 'resolved'] as Tab[]).map((k) => ({ k, label: t(`a.is.${k}`) }))} value={tab} onChange={(k) => { setTab(k); setPage(0); }} />
      <div className="mt-4" />
      <Table>
        <thead><tr><Th>{t('a.col.type')}</Th><Th>{t('a.col.order')}</Th><Th>{t('a.reporter')}</Th><Th>{t('a.col.created')}</Th><Th>SLA</Th><Th>{t('a.col.status')}</Th></tr></thead>
        <tbody>
          <TableState loading={res.loading} error={res.error} empty={!d?.rows.length} cols={6} onRetry={res.reload} />
          {d?.rows.map((r) => (
            <tr key={r.id} onClick={() => setSel(r)} className="cursor-pointer hover:bg-slate-50">
              <Td className="font-semibold">{t(`a.it.${r.type}`)}</Td><Td className="font-mono text-xs">{d.codes[r.order_id] ?? '—'}</Td><Td>{d.names[r.reporter_id] ?? '—'}</Td>
              <Td className="text-xs text-muted">{fmtDT(r.created_at, locale)}</Td>
              <Td>{r.resolved_at ? <span className="text-xs text-muted">✓</span> : <Pill tone={sla(r.created_at) as any}>{age(r.created_at)}</Pill>}</Td>
              <Td><Pill tone={r.status === 'open' ? 'amber' : r.status === 'in_review' ? 'blue' : r.status === 'resolved' ? 'green' : 'gray'}>{t(`a.is.${r.status}`)}</Pill></Td>
            </tr>
          ))}
        </tbody>
      </Table>
      <Pager page={page} total={d?.count ?? 0} onPage={setPage} />
      {sel && <IssueDrawer key={sel.id} issue={sel} code={d?.codes[sel.order_id]} reporter={d?.names[sel.reporter_id]} canEdit={canEdit} me={profile.id} onClose={() => setSel(null)} onSaved={() => { setSel(null); res.reload(); }} />}
    </Guard>
  );
}

function IssueDrawer({ issue, code, reporter, canEdit, me, onClose, onSaved }: { issue: any; code?: string; reporter?: string; canEdit: boolean; me: string; onClose: () => void; onSaved: () => void }) {
  const { t, locale } = useI18n();
  const [status, setStatus] = useState<string>(issue.status); const [resolution, setRes] = useState<string>(issue.resolution ?? ''); const [refund, setRefund] = useState<string>(issue.refund_amount?.toString() ?? '');
  const [assign, setAssign] = useState<boolean>(issue.assigned_to === me); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  useEffect(() => { const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);
  const closing = status === 'resolved' || status === 'rejected';
  const save = async () => {
    setBusy(true); setErr(null);
    const { error } = await supabase.from('issues').update({
      status, resolution: resolution.trim() || null, refund_amount: refund ? Number(refund) : null,
      assigned_to: assign ? me : issue.assigned_to, resolved_at: closing ? new Date().toISOString() : null,
    }).eq('id', issue.id);
    setBusy(false); if (error) setErr(errText({ code: error.message }, locale)); else onSaved();
  };
  return (
    <div className="fixed inset-0 z-50 bg-black/30" onClick={onClose}>
      <aside onClick={(e) => e.stopPropagation()} className="absolute inset-y-0 end-0 w-[480px] max-w-full overflow-y-auto bg-white p-6 shadow-2xl">
        <div className="mb-4 flex items-start justify-between"><div><h2 className="text-lg font-bold">{t(`a.it.${issue.type}`)}</h2><div className="text-xs text-muted">{reporter} · {fmtDT(issue.created_at, locale)}</div></div><button onClick={onClose} className="text-xl text-muted" aria-label="close">✕</button></div>
        <div className="space-y-4">
          <div className="rounded-xl bg-slate-50 p-4 text-sm">{issue.details || <span className="text-muted">{t('a.noDetails')}</span>}</div>
          {issue.photos?.length > 0 && <div className="grid grid-cols-2 gap-2">{issue.photos.map((p: string) => <SignedImg key={p} bucket="issue-photos" path={p} alt="photo" className="max-h-40" />)}</div>}
          <div className="text-sm">{t('a.col.order')}: <Link href={`/admin/orders/${issue.order_id}`} className="font-mono font-bold text-brand-700">{code ?? '…'} ↗</Link></div>
          {canEdit ? (
            <div className="space-y-3 border-t border-line pt-4">
              <Field label={t('a.col.status')}><Select value={status} onChange={(e) => setStatus(e.target.value)} className="!min-h-10 !rounded-xl !text-sm">{['open', 'in_review', 'resolved', 'rejected'].map((s) => <option key={s} value={s}>{t(`a.is.${s}`)}</option>)}</Select></Field>
              <Field label={t('a.refundAmount')}><Input type="number" min={0} value={refund} onChange={(e) => setRefund(e.target.value)} className="!min-h-10 !rounded-xl !text-sm" /></Field>
              <Field label={t('a.resolution')}><Textarea rows={4} value={resolution} onChange={(e) => setRes(e.target.value)} /></Field>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={assign} onChange={(e) => setAssign(e.target.checked)} />{t('a.assignMe')}</label>
              {err && <Banner tone="red">{err}</Banner>}
              <Btn onClick={save} loading={busy} disabled={closing && !resolution.trim()} className="!w-full">{t('save')}</Btn>
              {closing && !resolution.trim() && <div className="text-xs text-muted">{t('a.resolutionRequired')}</div>}
            </div>
          ) : <Banner tone="gray">{t('a.readOnlyRole')}</Banner>}
          {!canEdit && issue.resolution && <div className="text-sm"><b>{t('a.resolution')}:</b> {issue.resolution}</div>}
        </div>
      </aside>
    </div>
  );
}
