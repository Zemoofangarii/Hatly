'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useProfile } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { errText } from '@/lib/api';
import { Banner, Button, Card, Empty, Page, Pill, Spinner } from '@/components/ui';
import { ADDR_KEY, pickCurrent, useAddresses } from '@/components/customer/kit';

export default function Addresses() {
  const { t, locale } = useI18n();
  const { session } = useProfile('customer');
  const { list, loading, error, reload } = useAddresses(session?.user.id);
  const [sel, setSel] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (list.length) setSel(pickCurrent(list)?.id ?? null); }, [list]);

  const choose = (id: string) => { localStorage.setItem(ADDR_KEY, id); setSel(id); };
  const makeDefault = async (id: string) => {
    setBusy(id); setErr(null);
    const uid = session!.user.id;
    const a = await supabase.from('addresses').update({ is_default: false }).eq('user_id', uid);
    const b = await supabase.from('addresses').update({ is_default: true }).eq('id', id);
    setBusy(null);
    if (a.error || b.error) setErr(errText(a.error ?? b.error, locale)); else reload();
  };
  const remove = async (id: string) => {
    if (!confirm(t('c.deleteAddrConfirm'))) return;
    setBusy(id); setErr(null);
    const { error: e } = await supabase.from('addresses').delete().eq('id', id);
    setBusy(null);
    if (e) setErr(e.code === '23503' ? t('c.addrInUse') : errText(e, locale)); else reload();
  };

  return (
    <Page title={t('c.addresses')} back="/c" footer={<Link href="/c/addresses/new" className="grid min-h-12 place-items-center rounded-2xl bg-brand-800 text-[15px] font-semibold text-white">+ {t('c.addAddress')}</Link>}>
      {loading && <Spinner label={t('loading')} />}
      {error && <Banner tone="red">{error} <button className="font-bold underline" onClick={reload}>{t('retry')}</button></Banner>}
      {err && <Banner tone="red">{err}</Banner>}
      {!loading && !error && list.length === 0 && <Empty icon="📍" title={t('c.noAddressTitle')} body={t('c.noAddressBody')} />}
      {list.map((a) => (
        <Card key={a.id} tone={sel === a.id ? 'brand' : undefined}>
          <button className="block w-full text-start" onClick={() => choose(a.id)}>
            <div className="flex items-center gap-2"><span className="font-bold">{a.label}</span>{a.is_default && <Pill tone="green">{t('c.default')}</Pill>}{sel === a.id && <Pill tone="blue">✓ {t('c.deliverHere')}</Pill>}</div>
            <div className="text-sm text-muted">{a.line}</div>
            {a.building_notes && <div className="text-[13px] text-muted">🏢 {a.building_notes}</div>}
            {a.delivery_note && <div className="text-[13px] text-muted">📝 {a.delivery_note}</div>}
          </button>
          <div className="mt-2 flex gap-2">
            {!a.is_default && <Button variant="secondary" className="!min-h-11 !text-[13px]" loading={busy === a.id} onClick={() => makeDefault(a.id)}>{t('c.setDefault')}</Button>}
            <Button variant="ghost" className="!min-h-11 !text-[13px] !text-danger" disabled={busy === a.id} onClick={() => remove(a.id)}>{t('c.delete')}</Button>
          </div>
        </Card>
      ))}
    </Page>
  );
}
