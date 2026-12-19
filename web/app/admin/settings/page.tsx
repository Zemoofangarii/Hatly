'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { Banner, Field, Input, Pill, Select } from '@/components/ui';
import { Btn, fmtDT, Guard, namesFor, ok, PageHead, Pager, PAGE, Panel, selCls, Table, TableState, Tabs, Td, Th, useAdmin, useQuery } from '@/components/admin/kit';

type Tab = 'admins' | 'dispatch' | 'zones' | 'audit';
export default function SettingsPage() {
  const { t } = useI18n(); const { hasRole } = useAdmin(); const [tab, setTab] = useState<Tab>('admins');
  return (
    <Guard section="settings">
      <PageHead title={t('a.nav.settings')} />
      <Tabs tabs={(['admins', 'dispatch', 'zones', 'audit'] as Tab[]).filter((k) => k !== 'audit' || hasRole()).map((k) => ({ k, label: t(`a.st.${k}`) }))} value={tab} onChange={setTab} />
      <div className="mt-5">{tab === 'admins' ? <Admins /> : tab === 'dispatch' ? <Dispatch /> : tab === 'zones' ? <Zones /> : <Audit />}</div>
    </Guard>
  );
}

function Admins() {
  const { t } = useI18n();
  const res = useQuery(async () => ok<any[]>(supabase.from('profiles').select('id, full_name, admin_role, blocked, created_at').eq('role', 'admin').order('created_at')), []);
  return (
    <div className="grid grid-cols-[1fr_360px] gap-5">
      <Table>
        <thead><tr><Th>{t('a.col.name')}</Th><Th>{t('a.st.role')}</Th><Th>{t('a.col.status')}</Th></tr></thead>
        <tbody><TableState loading={res.loading} error={res.error} empty={!res.data?.length} cols={3} />
          {res.data?.map((a) => <tr key={a.id}><Td className="font-semibold">{a.full_name ?? '—'}</Td><Td><Pill tone="blue">{a.admin_role ? t(`a.role.${a.admin_role}`) : '—'}</Pill></Td><Td>{a.blocked ? <Pill tone="red">{t('a.blocked')}</Pill> : <Pill tone="green">{t('a.activeStatus')}</Pill>}</Td></tr>)}
        </tbody>
      </Table>
      <Panel title={t('a.st.invite')}>
        <div className="space-y-3 opacity-60">
          <Field label="Email"><Input type="email" disabled className="!min-h-10 !rounded-xl !text-sm" /></Field>
          <Field label={t('a.st.role')}><Select disabled className="!min-h-10 !rounded-xl !text-sm">{['super', 'ops', 'finance', 'support'].map((r) => <option key={r}>{t(`a.role.${r}`)}</option>)}</Select></Field>
          <Btn disabled className="!w-full">{t('a.st.invite')}</Btn>
        </div>
        <div className="mt-3"><Banner tone="gray">{t('a.st.inviteNote')}</Banner></div>
      </Panel>
    </div>
  );
}

function Dispatch() {
  const { t } = useI18n();
  const res = useQuery(async () => (await ok<any[]>(supabase.from('pricing_rule_sets').select('version, rules').eq('status', 'active').is('zone_id', null)))[0] ?? null, []);
  const r = res.data?.rules; const rows: [string, string | number][] = r ? [
    [t('a.p.offerTimeout'), `${r.offerTimeoutSec}s`], [t('a.p.seqOffers'), r.maxSequentialOffers], [t('a.p.subTimeout'), `${r.substitutionTimeoutSec}s`], [t('a.p.quoteTtl'), `${r.quoteTtlSec}s`],
    [t('a.p.noShowWait'), `${r.noShowWaitMin} ${t('min')}`], [t('a.p.debtLimit'), `${r.courierDebtLimit} ${t('egp')}`], [t('a.p.maxService'), `${r.maxServiceKm} ${t('km')}`], [t('a.p.deadFree'), `${r.deadheadFreeKm} ${t('km')}`],
  ] : [];
  return (
    <Panel title={t('a.st.dispatch')} right={<Link href="/admin/pricing" className="font-bold text-brand-700">{t('a.st.editInPricing')} ↗</Link>}>
      {res.loading ? t('loading') : res.error ? <Banner tone="red">{res.error}</Banner> : !r ? <Banner tone="amber">{t('a.p.noRules')}</Banner> : (
        <dl className="grid grid-cols-4 gap-4">{rows.map(([k, v]) => <div key={k} className="rounded-xl bg-slate-50 p-4"><dt className="text-xs text-muted">{k}</dt><dd className="mt-1 text-xl font-bold">{v}</dd></div>)}</dl>
      )}
    </Panel>
  );
}

function Zones() {
  const { t } = useI18n();
  const res = useQuery(async () => ok<any[]>(supabase.from('zones').select('id, name_en, name_ar, active').order('name_en')), []);
  return (
    <div className="grid grid-cols-[1fr_360px] gap-5">
      <Table>
        <thead><tr><Th>{t('a.st.nameEn')}</Th><Th>{t('a.st.nameAr')}</Th><Th>{t('a.col.status')}</Th></tr></thead>
        <tbody><TableState loading={res.loading} error={res.error} empty={!res.data?.length} cols={3} />
          {res.data?.map((z) => <tr key={z.id}><Td className="font-semibold">{z.name_en}</Td><Td>{z.name_ar}</Td><Td>{z.active ? <Pill tone="green">{t('a.activeStatus')}</Pill> : <Pill>{t('a.inactive')}</Pill>}</Td></tr>)}
        </tbody>
      </Table>
      <Panel title={t('a.st.zones')}><Btn disabled className="!w-full">✏️ {t('a.st.drawZone')}</Btn><div className="mt-3"><Banner tone="gray">{t('a.st.drawNote')}</Banner></div></Panel>
    </div>
  );
}

function Audit() {
  const { t, locale } = useI18n(); const [action, setAction] = useState(''); const [page, setPage] = useState(0);
  const res = useQuery(async () => {
    let q: any = supabase.from('audit_log').select('*', { count: 'exact' }).order('at', { ascending: false });
    if (action) q = q.eq('action', action);
    const { data, error, count } = await q.range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new Error(error.message);
    const acts = await ok<any[]>(supabase.from('audit_log').select('action').order('at', { ascending: false }).limit(500));
    return { rows: (data ?? []) as any[], count: count ?? 0, names: await namesFor((data ?? []).map((r: any) => r.actor_id)), actions: Array.from(new Set(acts.map((a) => a.action))) };
  }, [action, page]);
  return (
    <>
      <div className="mb-3"><select className={selCls} value={action} onChange={(e) => { setAction(e.target.value); setPage(0); }}><option value="">{t('a.st.allActions')}</option>{res.data?.actions.map((a) => <option key={a} value={a}>{a}</option>)}</select></div>
      <Table>
        <thead><tr><Th>{t('a.col.date')}</Th><Th>{t('a.st.actor')}</Th><Th>{t('a.st.action')}</Th><Th>{t('a.st.target')}</Th><Th>{t('a.st.diff')}</Th></tr></thead>
        <tbody><TableState loading={res.loading} error={res.error} empty={!res.data?.rows.length} cols={5} />
          {res.data?.rows.map((r) => <tr key={r.id}><Td className="whitespace-nowrap text-xs text-muted">{fmtDT(r.at, locale)}</Td><Td>{r.actor_id ? res.data!.names[r.actor_id] ?? '—' : '—'}</Td><Td className="font-mono text-xs font-bold">{r.action}</Td><Td className="max-w-40 truncate font-mono text-xs">{r.target}</Td><Td className="max-w-72 truncate font-mono text-[11px] text-muted"><span dir="ltr">{r.diff ? JSON.stringify(r.diff) : ''}</span></Td></tr>)}
        </tbody>
      </Table>
      <Pager page={page} total={res.data?.count ?? 0} onPage={setPage} />
    </>
  );
}
