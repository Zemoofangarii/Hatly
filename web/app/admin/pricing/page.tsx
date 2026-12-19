'use client';
import { useEffect, useMemo, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { TIER, VEHICLE } from '@/lib/status';
import { Banner, Field, Input, Money, Pill, Select } from '@/components/ui';
import { Btn, ConfirmDialog, fmtDT, Guard, ok, PageHead, Panel, Table, Tabs, Td, Th, useAdmin, useQuery } from '@/components/admin/kit';
import { deliveryFee, diffRules, eligibility, Rules, splitFee, TierKey, VehicleKey } from '@/components/admin/pricing-math';

interface RuleRow { version: number; rules: Rules; status: 'draft' | 'active' | 'archived'; zone_id: string | null; published_at: string | null; created_at: string }
type Tab = 'draft' | 'published' | 'history';
const TIERS: TierKey[] = ['light', 'medium', 'heavy', 'xheavy']; const VEHS: VehicleKey[] = ['foot', 'bicycle', 'motorbike'];
const getPath = (o: any, p: string[]) => p.reduce((a, k) => a?.[k], o);
const setPath = (o: any, p: string[], v: number) => { const c = structuredClone(o); let r = c; p.slice(0, -1).forEach((k) => (r = r[k])); r[p[p.length - 1]] = v; return c; };

export default function PricingPage() {
  const { t, locale } = useI18n(); const { hasRole } = useAdmin(); const canEdit = hasRole('ops');
  const q = useQuery(async () => (await ok<RuleRow[]>(supabase.from('pricing_rule_sets').select('version, rules, status, zone_id, published_at, created_at').is('zone_id', null).order('version', { ascending: false }))), []);
  const active = q.data?.find((r) => r.status === 'active') ?? null; const draft = q.data?.find((r) => r.status === 'draft') ?? null;
  const [tab, setTab] = useState<Tab>('draft'); const [edit, setEdit] = useState<Rules | null>(null);
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<{ tone: 'green' | 'red'; text: string } | null>(null);
  const [publish, setPublish] = useState(false); const [restore, setRestore] = useState<RuleRow | null>(null);
  const baseRules = draft?.rules ?? active?.rules ?? null;
  const baseKey = JSON.stringify(baseRules);
  useEffect(() => { if (baseRules) setEdit(structuredClone(baseRules)); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [baseKey]);
  const dirty = !!edit && JSON.stringify(edit) !== baseKey;
  const shown = tab === 'published' ? active?.rules ?? null : edit; const readOnly = tab !== 'draft' || !canEdit;
  const changes = useMemo(() => (edit && active ? diffRules(active.rules, edit) : []), [edit, active]);

  const saveDraft = async (rules: Rules) => {
    setBusy(true); setMsg(null);
    try {
      if (draft) { const { error } = await supabase.from('pricing_rule_sets').update({ rules: { ...rules, version: draft.version } }).eq('version', draft.version); if (error) throw error; }
      else {
        const { data, error } = await supabase.from('pricing_rule_sets').insert({ rules, status: 'draft' }).select('version').single(); if (error) throw error;
        await supabase.from('pricing_rule_sets').update({ rules: { ...rules, version: data.version } }).eq('version', data.version);
      }
      setMsg({ tone: 'green', text: t('a.p.saved') }); await q.reload();
    } catch (e: any) { setMsg({ tone: 'red', text: e?.message ?? 'ERROR' }); }
    setBusy(false);
  };
  const num = (label: string, path: string[], o: { suffix?: string; scale?: number; step?: number } = {}) => {
    const raw = shown ? getPath(shown, path) : undefined; const sc = o.scale ?? 1;
    return (
      <Field label={label}>
        <div className="relative">
          <Input type="number" step={o.step ?? 1} disabled={readOnly} value={raw == null ? '' : Math.round(raw * sc * 100) / 100}
            onChange={(e) => edit && setEdit(setPath(edit, path, e.target.value === '' ? 0 : Math.round((Number(e.target.value) / sc) * 10000) / 10000))} className="!min-h-10 !rounded-xl !px-3 !text-sm" />
          {o.suffix && <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-xs text-muted">{o.suffix}</span>}
        </div>
      </Field>
    );
  };

  if (q.loading) return <div className="py-20 text-center text-muted">{t('loading')}</div>;
  if (q.error) return <Banner tone="red">{q.error}</Banner>;
  if (!shown) return <Banner tone="amber">{t('a.p.noRules')}</Banner>;
  const egp = t('egp');

  return (
    <Guard section="pricing">
      <PageHead title={t('a.nav.pricing')} sub={active ? `${t('a.p.activeVersion')} v${active.version}${active.published_at ? ` · ${fmtDT(active.published_at, locale)}` : ''}` : undefined}
        right={canEdit && tab === 'draft' && <>
          {dirty && <Pill tone="amber">{t('a.p.unsaved')}</Pill>}
          <Btn variant="secondary" disabled={!dirty || busy} onClick={() => baseRules && setEdit(structuredClone(baseRules))}>{t('a.p.discard')}</Btn>
          <Btn variant="secondary" loading={busy} disabled={!dirty} onClick={() => edit && saveDraft(edit)}>{t('a.p.saveDraft')}</Btn>
          <Btn disabled={!draft || dirty || busy || !changes.length} onClick={() => setPublish(true)}>🚀 {t('a.p.publish')}</Btn>
        </>} />
      {msg && <div className="mb-4"><Banner tone={msg.tone}>{msg.text}</Banner></div>}
      {!canEdit && <div className="mb-4"><Banner tone="gray">{t('a.p.readOnly')}</Banner></div>}
      <Tabs tabs={[{ k: 'draft' as Tab, label: t('a.p.tabDraft') }, { k: 'published' as Tab, label: t('a.p.tabPublished') }, { k: 'history' as Tab, label: t('a.p.tabHistory') }]} value={tab} onChange={setTab} />
      {tab === 'history' ? (
        <div className="mt-5">
          <Table>
            <thead><tr><Th>{t('a.p.version')}</Th><Th>{t('a.col.status')}</Th><Th>{t('a.created')}</Th><Th>{t('a.p.publishedAt')}</Th><Th>{t('a.p.baseKm')}</Th><Th>{t('a.p.commission')}</Th><Th /></tr></thead>
            <tbody>{q.data!.map((r) => (
              <tr key={r.version}><Td className="font-bold">v{r.version}</Td><Td><Pill tone={r.status === 'active' ? 'green' : r.status === 'draft' ? 'amber' : 'gray'}>{t(`a.p.st.${r.status}`)}</Pill></Td><Td className="text-xs text-muted">{fmtDT(r.created_at, locale)}</Td><Td className="text-xs text-muted">{fmtDT(r.published_at, locale)}</Td>
                <Td>{r.rules.baseFee} + {r.rules.perKm}/{t('km')}</Td><Td>{Math.round(r.rules.commissionRate * 100)}%</Td>
                <Td>{canEdit && r.status !== 'draft' && <Btn variant="secondary" onClick={() => setRestore(r)}>{t('a.p.restore')}</Btn>}</Td></tr>
            ))}</tbody>
          </Table>
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-[minmax(0,1fr)_380px] gap-5">
          <div className="space-y-5">
            <Panel title={t('a.p.base')}><div className="grid grid-cols-2 gap-4">{num(t('a.p.baseFee'), ['baseFee'], { suffix: egp })}{num(t('a.p.perKm'), ['perKm'], { suffix: `${egp}/${t('km')}`, step: 0.5 })}</div></Panel>
            <Panel title={t('a.p.weightTiers')}>
              <div className="space-y-3">{TIERS.map((k) => (
                <div key={k} className="grid grid-cols-[110px_1fr_1fr_1fr] items-end gap-3"><div className="pb-2.5 text-sm font-bold">{locale === 'ar' ? TIER[k].ar : TIER[k].en}</div>
                  {num(t('a.p.minKg'), ['tiers', k, 'min'], { suffix: 'kg', step: 0.5 })}{num(t('a.p.maxKg'), ['tiers', k, 'max'], { suffix: 'kg', step: 0.5 })}{num(t('a.p.surcharge'), ['tiers', k, 'surcharge'], { suffix: egp })}</div>
              ))}</div>
            </Panel>
            <Panel title={t('a.p.vehicles')}>
              <div className="space-y-3">{VEHS.map((v) => (
                <div key={v} className="grid grid-cols-[110px_1fr_1fr_1fr] items-end gap-3"><div className="pb-2.5 text-sm font-bold">{VEHICLE[v].icon} {t(`a.v.${v}`)}</div>
                  {num(t('a.p.maxKm'), ['vehicles', v, 'maxKm'], { suffix: t('km'), step: 0.5 })}{num(t('a.p.maxKg'), ['vehicles', v, 'maxKg'], { suffix: 'kg' })}{num(t('a.p.tierFee'), ['vehicles', v, 'tierFee'], { suffix: `+${egp}` })}</div>
              ))}</div>
            </Panel>
            <Panel title={t('a.p.payouts')}><div className="grid grid-cols-4 gap-4">
              {num(t('a.p.commission'), ['commissionRate'], { suffix: '%', scale: 100 })}{num(t('a.p.minPayout'), ['minCourierPayout'], { suffix: egp })}
              {num(t('a.p.deadFree'), ['deadheadFreeKm'], { suffix: t('km'), step: 0.5 })}{num(t('a.p.deadBonus'), ['deadheadBonusPerKm'], { suffix: `${egp}/${t('km')}`, step: 0.5 })}
              {num(t('a.p.debtLimit'), ['courierDebtLimit'], { suffix: egp })}
            </div></Panel>
            <Panel title={t('a.p.fees')}><div className="grid grid-cols-4 gap-4">
              {num(t('a.p.cancelAtShop'), ['cancelFeeAtShop'], { suffix: egp })}{num(t('a.p.noShowFee'), ['noShowFee'], { suffix: egp })}{num(t('a.p.noShowWait'), ['noShowWaitMin'], { suffix: t('min') })}{num(t('a.p.waitFee'), ['waitFeeAfterMin'], { suffix: t('min') })}
            </div></Panel>
            <Panel title={t('a.p.receipts')}><div className="grid grid-cols-4 gap-4">
              {num(t('a.p.tolPct'), ['receiptTolerancePct'], { suffix: '%', scale: 100 })}{num(t('a.p.tolFlat'), ['receiptToleranceFlat'], { suffix: egp })}{num(t('a.p.photoThr'), ['receiptPhotoThreshold'], { suffix: egp })}{num(t('a.p.maxEst'), ['maxEstimatedReceipt'], { suffix: egp })}
              {num(t('a.p.noEstAllow'), ['receiptNoEstimateAllowance'], { suffix: egp })}
            </div></Panel>
            <Panel title={t('a.p.dispatch')}><div className="grid grid-cols-4 gap-4">
              {num(t('a.p.offerTimeout'), ['offerTimeoutSec'], { suffix: 's' })}{num(t('a.p.seqOffers'), ['maxSequentialOffers'])}{num(t('a.p.quoteTtl'), ['quoteTtlSec'], { suffix: 's' })}{num(t('a.p.subTimeout'), ['substitutionTimeoutSec'], { suffix: 's' })}
              {num(t('a.p.maxService'), ['maxServiceKm'], { suffix: t('km') })}{num(t('a.p.hardMaxKg'), ['hardMaxKg'], { suffix: 'kg' })}
            </div></Panel>
          </div>
          <div className="space-y-5">
            <div className="sticky top-20 space-y-5">
              <Simulator rules={shown} />
              {tab === 'draft' && (
                <Panel title={t('a.p.changes')} right={changes.length}>
                  {!active ? <div className="text-sm text-muted">{t('a.p.noActive')}</div> : !changes.length ? <div className="text-sm text-muted">{t('a.p.noChanges')}</div> : (
                    <ul className="max-h-64 space-y-1.5 overflow-y-auto text-xs" dir="ltr">{changes.map((c) => <li key={c.path} className="flex justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5"><span className="font-mono font-semibold">{c.path}</span><span><s className="text-muted">{String(c.from)}</s> → <b className="text-brand-800">{String(c.to)}</b></span></li>)}</ul>
                  )}
                </Panel>
              )}
            </div>
          </div>
        </div>
      )}
      <ConfirmDialog open={publish} onClose={() => setPublish(false)} title={t('a.p.publishTitle')} body={t('a.p.publishBody', { n: changes.length })} confirmLabel={t('a.p.publish')}
        onConfirm={async () => { const { error } = await supabase.rpc('publish_rules', { p_version: draft!.version }); if (error) throw new Error(error.message.split('\n')[0]); setMsg({ tone: 'green', text: t('a.p.published') }); await q.reload(); setTab('published'); }} />
      <ConfirmDialog open={!!restore} onClose={() => setRestore(null)} title={t('a.p.restoreTitle', { v: restore?.version ?? '' })} body={draft ? t('a.p.restoreOverwrite') : t('a.p.restoreBody')}
        onConfirm={async () => { await saveDraft(restore!.rules); setTab('draft'); }} />
    </Guard>
  );
}

function Simulator({ rules }: { rules: Rules }) {
  const { t } = useI18n();
  const [km, setKm] = useState('2.4'); const [tier, setTier] = useState<TierKey>('medium'); const [kg, setKg] = useState(''); const [pickupKm, setPickupKm] = useState('1');
  const dist = Number(km) || 0; const el = eligibility({ distanceKm: dist, tier, kg: kg ? Number(kg) : null }, rules);
  const rows = VEHS.map((v) => {
    const reason = el.error ? el.error : (el.rejected as Record<string, string>)[v];
    if (reason || !dist) return { v, reason: reason ?? 'INVALID_DISTANCE' };
    const f = deliveryFee({ distanceKm: dist, tier, vehicle: v }, rules); return { v, f, s: splitFee(f.total, Number(pickupKm) || 0, rules) };
  });
  return (
    <Panel title={`🧮 ${t('a.p.simulator')}`}>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('a.p.simKm')}><Input type="number" step="0.1" value={km} onChange={(e) => setKm(e.target.value)} className="!min-h-10 !rounded-xl !text-sm" /></Field>
        <Field label={t('a.p.simPickupKm')}><Input type="number" step="0.1" value={pickupKm} onChange={(e) => setPickupKm(e.target.value)} className="!min-h-10 !rounded-xl !text-sm" /></Field>
        <Field label={t('a.p.simTier')}><Select value={tier} onChange={(e) => setTier(e.target.value as TierKey)} className="!min-h-10 !rounded-xl !text-sm">{TIERS.map((k) => <option key={k} value={k}>{TIER[k].en}</option>)}</Select></Field>
        <Field label={t('a.p.simKg')}><Input type="number" value={kg} disabled={tier === 'light' || tier === 'medium'} onChange={(e) => setKg(e.target.value)} className="!min-h-10 !rounded-xl !text-sm" /></Field>
      </div>
      <div className="mt-4 space-y-2">
        {rows.map((r) => (
          <div key={r.v} className={`rounded-xl border p-3 text-sm ${r.f ? 'border-brand-200 bg-brand-50' : 'border-line bg-slate-50 text-muted'}`}>
            <div className="flex items-center justify-between"><b>{VEHICLE[r.v].icon} {t(`a.v.${r.v}`)}</b>{r.f ? <b className="text-base"><Money v={r.f.total} /></b> : <span className="text-xs">{t(`a.p.reason.${r.reason}`)}</span>}</div>
            {r.f && r.s && <div className="mt-1.5 grid grid-cols-3 gap-2 text-xs text-muted"><span>{t('a.courierPayout')}<br /><b className="text-ink"><Money v={r.s.courierPayout} /></b></span><span>{t('a.commission')}<br /><b className="text-ink"><Money v={r.s.commission} /></b></span><span>{t('a.subsidy')}<br /><b className="text-ink"><Money v={r.s.platformSubsidy} /></b></span></div>}
          </div>
        ))}
      </div>
    </Panel>
  );
}
