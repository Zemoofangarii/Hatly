'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useProfile } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { errText } from '@/lib/api';
import { Banner, Button, Field, Input, Page, Textarea } from '@/components/ui';
import MapLazy from '@/components/MapLazy';
import { ADDR_KEY, DOKKI, LatLng, Toggle, cx, geoStr, getGps, useAddresses } from '@/components/customer/kit';

export default function NewAddress() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const { session } = useProfile('customer');
  const uid = session?.user.id;
  const { list } = useAddresses(uid);
  const [pt, setPt] = useState<LatLng | null>(null);
  const [center, setCenter] = useState<LatLng>(DOKKI);
  const [label, setLabel] = useState('Home');
  const [line, setLine] = useState(''); const [bnotes, setBnotes] = useState(''); const [dnote, setDnote] = useState('');
  const [makeDef, setMakeDef] = useState(false);
  const [gpsOff, setGpsOff] = useState(false); const [gpsBusy, setGpsBusy] = useState(false);
  const [saving, setSaving] = useState(false); const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (list.length === 0) setMakeDef(true); }, [list.length]);

  const gps = async () => {
    setGpsBusy(true); setGpsOff(false);
    try { const p = await getGps(); setPt(p); setCenter(p); } catch { setGpsOff(true); }
    setGpsBusy(false);
  };
  const save = async () => {
    if (!pt || !uid) return;
    setSaving(true); setErr(null);
    try {
      if (makeDef) { const r = await supabase.from('addresses').update({ is_default: false }).eq('user_id', uid); if (r.error) throw r.error; }
      const { data, error } = await supabase.from('addresses').insert({
        user_id: uid, label: label.trim() || 'Home', line: line.trim(), building_notes: bnotes.trim() || null, delivery_note: dnote.trim() || null,
        geo: geoStr(pt), is_default: makeDef,
      }).select('id').single();
      if (error) throw error;
      localStorage.setItem(ADDR_KEY, data.id);
      router.replace('/c/addresses');
    } catch (e) { setErr(errText(e, locale)); setSaving(false); }
  };
  const labels = [['Home', t('c.lblHome')], ['Work', t('c.lblWork')], ['Other', t('c.lblOther')]] as const;
  const ok = !!pt && line.trim().length >= 3;

  return (
    <Page title={t('c.newAddress')} back="/c/addresses" footer={<Button loading={saving} disabled={!ok} onClick={save}>{t('save')}</Button>}>
      {gpsOff && (
        <Banner tone="amber" title={`📍 ${t('c.gpsOffTitle')}`}>
          {t('c.gpsOffBody')}
          {list.length > 0 && <button onClick={() => router.push('/c/addresses')} className="mt-2 block min-h-11 font-bold underline">{t('c.useSaved')}</button>}
        </Banner>
      )}
      <MapLazy height={240} center={center} points={pt ? [{ ...pt, kind: 'home' }] : []} onPick={setPt} />
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] text-muted">{pt ? `✓ ${t('c.pinSet')}` : t('c.tapMap')}</span>
        <Button variant="secondary" className="!w-auto !min-h-11 !text-[13px]" loading={gpsBusy} onClick={gps}>🎯 {t('c.useGps')}</Button>
      </div>
      <div className="flex gap-2">
        {labels.map(([v, l]) => (
          <button key={v} onClick={() => setLabel(v)} className={cx('min-h-11 rounded-full border px-4 text-sm font-bold', label === v ? 'border-brand-800 bg-brand-800 text-white' : 'border-line bg-white')}>{l}</button>
        ))}
      </div>
      <Field label={t('c.addrLine')}><Input value={line} onChange={(e) => setLine(e.target.value)} placeholder={t('c.addrLinePh')} /></Field>
      <Field label={t('c.buildingNotes')}><Input value={bnotes} onChange={(e) => setBnotes(e.target.value)} placeholder={t('c.buildingNotesPh')} /></Field>
      <Field label={t('c.deliveryNote')}><Textarea rows={2} value={dnote} onChange={(e) => setDnote(e.target.value)} placeholder={t('c.deliveryNotePh')} /></Field>
      <Toggle on={makeDef} onChange={setMakeDef} label={t('c.makeDefault')} />
      {err && <Banner tone="red">{err}</Banner>}
    </Page>
  );
}
