'use client';
import { useState } from 'react';
import { errText } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { VEHICLE } from '@/lib/status';
import type { Profile, Vehicle } from '@/lib/types';
import { Banner, Button, Card, Field, Input, LangToggle, Money, Page } from '@/components/ui';
import type { CourierRow } from './ctx';
import PhotoPick from './PhotoPick';
import { uploadPhoto } from './util';

const LIMITS: Record<Vehicle, { km: number; kg: number }> = { foot: { km: 1.5, kg: 3 }, bicycle: { km: 5, kg: 8 }, motorbike: { km: 25, kg: 30 } };

/** Courier onboarding (D1, D2) and application status (D3): everything before the app itself. */
export default function Gate({ profile, courier, owed, onChanged }: { profile: Profile; courier: CourierRow | null; owed: number; onChanged: () => Promise<void> }) {
  const { t } = useI18n();
  const [reupload, setReupload] = useState(false);
  const header = <LangToggle />;

  if (!courier || profile.role !== 'courier') return <VehicleStep profile={profile} onDone={onChanged} />;
  const v = courier.verification;
  if ((v === 'draft' && !courier.national_id_path) || (v === 'rejected' && reupload)) return <DocsStep courier={courier} onDone={async () => { setReupload(false); await onChanged(); }} />;

  if (v === 'draft' || v === 'pending_id') {
    return (
      <Page title={t('d.appStatus')} right={header}>
        <div className="grid place-items-center gap-2 py-10 text-center"><div className="text-5xl">⏳</div><h2 className="text-xl font-bold">{t('d.pendingTitle')}</h2><p className="max-w-72 text-sm text-muted">{t('d.pendingBody')}</p></div>
        <Button variant="secondary" onClick={onChanged}>{t('retry')}</Button>
      </Page>
    );
  }
  if (v === 'rejected') {
    return (
      <Page title={t('d.appStatus')} right={header}>
        <Banner tone="red" title={t('d.rejectedTitle')}>{courier.rejection_reason ?? t('d.noReason')}</Banner>
        <Button onClick={() => setReupload(true)}>{t('d.reupload')}</Button>
      </Page>
    );
  }
  return (
    <Page title={t('d.appStatus')} right={header}>
      <Banner tone="red" title={t('d.suspendedTitle')}>{courier.suspension_reason ?? t('d.noReason')}</Banner>
      {owed > 0 && <Card><div className="text-sm text-muted">{t('d.owedToHatly')}</div><Money v={owed} className="text-2xl font-bold" /></Card>}
      <p className="text-sm text-muted">{t('d.contactSupportBody')}</p>
      <Button variant="secondary" onClick={() => supabase.auth.signOut().then(() => location.assign('/login'))}>{t('logout')}</Button>
    </Page>
  );
}

function VehicleStep({ profile, onDone }: { profile: Profile; onDone: () => Promise<void> }) {
  const { t, locale } = useI18n();
  const [vehicle, setVehicle] = useState<Vehicle>('bicycle');
  const [name, setName] = useState(profile.full_name ?? '');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const go = async () => {
    setBusy(true); setErr(null);
    // become_courier is a SECURITY DEFINER RPC: it sets role='courier', full_name and creates the couriers row (verification 'draft')
    const { error } = await supabase.rpc('become_courier', { p_vehicle: vehicle, p_name: name.trim() });
    if (error) { setErr(errText({ code: error.message }, locale)); setBusy(false); return; }
    await onDone(); setBusy(false);
  };
  return (
    <Page title={t('d.earnTitle')} right={<LangToggle />} footer={<Button loading={busy} disabled={name.trim().length < 3} onClick={go}>{t('continue')}</Button>}>
      <p className="text-sm text-muted">{t('d.earnBody')}</p>
      <Field label={t('fullName')}><Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></Field>
      <div className="text-[13px] font-semibold text-muted">{t('d.chooseVehicle')}</div>
      {(Object.keys(LIMITS) as Vehicle[]).map((k) => (
        <button key={k} onClick={() => setVehicle(k)} className={`flex min-h-16 w-full items-center gap-3 rounded-2xl border p-3 text-start ${vehicle === k ? 'border-brand-500 bg-brand-50' : 'border-line bg-white'}`}>
          <span className="text-3xl">{VEHICLE[k].icon}</span>
          <span className="flex-1"><span className="block font-bold">{locale === 'ar' ? VEHICLE[k].ar : VEHICLE[k].en}</span><span className="block text-[13px] text-muted">{t('d.limits', { km: LIMITS[k].km, kg: LIMITS[k].kg })}</span></span>
          <span className={`grid h-6 w-6 place-items-center rounded-full border ${vehicle === k ? 'border-brand-700 bg-brand-700 text-white' : 'border-line'}`}>{vehicle === k && '✓'}</span>
        </button>
      ))}
      {err && <Banner tone="red">{err}</Banner>}
    </Page>
  );
}

function DocsStep({ courier, onDone }: { courier: CourierRow; onDone: () => Promise<void> }) {
  const { t, locale } = useI18n();
  const [nid, setNid] = useState<File | null>(null); const [selfie, setSelfie] = useState<File | null>(null); const [lic, setLic] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const needLic = courier.vehicle === 'motorbike';
  const ok = !!nid && !!selfie && (!needLic || !!lic) && consent;
  const go = async () => {
    setBusy(true); setErr(null);
    try {
      const folder = courier.id;
      const [a, b, c] = await Promise.all([uploadPhoto('courier-docs', folder, 'national_id', nid!), uploadPhoto('courier-docs', folder, 'selfie', selfie!), lic ? uploadPhoto('courier-docs', folder, 'license', lic) : Promise.resolve(null)]);
      const { error } = await supabase.rpc('submit_courier_docs', { p_national_id: a, p_selfie: b, p_license: c });
      if (error) throw Object.assign(new Error(error.message), { code: error.message });
      await onDone();
    } catch (e) { setErr(errText(e, locale)); } finally { setBusy(false); }
  };
  return (
    <Page title={t('d.docsTitle')} right={<LangToggle />} footer={<Button loading={busy} disabled={!ok} onClick={go}>{t('d.submitDocs')}</Button>}>
      {courier.verification === 'rejected' && <Banner tone="red" title={t('d.rejectedTitle')}>{courier.rejection_reason ?? t('d.noReason')}</Banner>}
      <Banner tone="gray">{t('d.docsHint')}</Banner>
      <PhotoPick required label={t('d.docNid')} hint={t('d.docNidHint')} file={nid} onChange={setNid} />
      <PhotoPick required label={t('d.docSelfie')} hint={t('d.docSelfieHint')} file={selfie} onChange={setSelfie} />
      {needLic && <PhotoPick required label={t('d.docLicense')} hint={t('d.docLicenseHint')} file={lic} onChange={setLic} />}
      <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-1 h-5 w-5" checked={consent} onChange={(e) => setConsent(e.target.checked)} />{t('d.docsConsent')}</label>
      {err && <Banner tone="red">{err}</Banner>}
    </Page>
  );
}
