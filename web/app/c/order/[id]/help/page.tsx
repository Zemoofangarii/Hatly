'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { errText } from '@/lib/api';
import { useOrder, useProfile } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { Banner, Button, Card, Field, Page, Spinner, Textarea } from '@/components/ui';
import { OfflineBanner, cx } from '@/components/customer/kit';

const TYPES = ['item_missing_or_wrong', 'cash_or_receipt', 'delivery_or_courier', 'other'] as const;

export default function Help() {
  const { id } = useParams<{ id: string }>();
  const { t, locale } = useI18n();
  const { session } = useProfile('customer');
  const { order, error } = useOrder(id);
  const [type, setType] = useState<(typeof TYPES)[number]>('item_missing_or_wrong');
  const [details, setDetails] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false); const [err, setErr] = useState<string | null>(null);
  const [ticket, setTicket] = useState<string | null>(null);

  if (error) return <Page title={t('c.helpTitle')} back={`/c/order/${id}`}><Banner tone="red">{error}</Banner></Page>;
  if (!order || !session) return <Page title={t('c.helpTitle')} back={`/c/order/${id}`}><Spinner label={t('loading')} /></Page>;
  const uid = session.user.id;

  const submit = async () => {
    setSaving(true); setErr(null);
    try {
      const photos: string[] = [];
      for (const f of files) {
        const path = `${uid}/${crypto.randomUUID()}.jpg`;
        const { error: ue } = await supabase.storage.from('issue-photos').upload(path, f, { contentType: f.type || 'image/jpeg' });
        if (ue) throw ue;
        photos.push(path);
      }
      const { data, error: ie } = await supabase.from('issues').insert({ order_id: id, reporter_id: uid, type, details: details.trim() || null, photos }).select('id').single();
      if (ie) throw ie;
      setTicket(String(data.id).slice(0, 8).toUpperCase());
    } catch (e) { setErr(errText(e, locale)); setSaving(false); }
  };

  if (ticket) {
    return (
      <Page title={t('c.helpTitle')} back={`/c/order/${id}`} footer={<Link href={`/c/order/${id}`} className="grid min-h-12 place-items-center rounded-2xl bg-brand-800 font-semibold text-white">{t('c.backToOrder')}</Link>}>
        <div className="grid place-items-center gap-1 py-10 text-center"><div className="grid h-16 w-16 place-items-center rounded-full bg-brand-100 text-3xl">✓</div>
          <h2 className="text-2xl font-extrabold">{t('c.ticketSent')}</h2><p className="max-w-72 text-sm text-muted">{t('c.ticketBody')}</p>
          <div className="mt-2 rounded-full bg-slate-100 px-4 py-1.5 text-sm font-bold" dir="ltr">#{ticket}</div></div>
      </Page>
    );
  }
  return (
    <Page title={t('c.helpTitle')} back={`/c/order/${id}`} step={`#${order.code}`} footer={<Button loading={saving} disabled={details.trim().length < 5 && files.length === 0} onClick={submit}>{t('c.sendReport')}</Button>}>
      <OfflineBanner />
      <h2 className="text-2xl font-extrabold">{t('c.whatWrong')}</h2>
      <div className="space-y-2">
        {TYPES.map((k) => (
          <button key={k} onClick={() => setType(k)} className={cx('flex min-h-12 w-full items-center gap-2 rounded-2xl border px-4 text-start text-sm', type === k ? 'border-brand-500 bg-brand-50 font-bold' : 'border-line bg-white')}>{type === k ? '◉' : '○'} {t(`c.issue.${k}`)}</button>
        ))}
      </div>
      <Field label={t('c.details')}><Textarea rows={4} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} placeholder={t('c.issueDetailsPh')} /></Field>
      <Card>
        <div className="mb-2 text-sm font-bold">{t('c.addPhotos')}</div>
        <div className="flex flex-wrap gap-2">
          {files.map((f, i) => (
            <div key={i} className="relative h-20 w-20 overflow-hidden rounded-xl border border-line">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={URL.createObjectURL(f)} alt="" className="h-full w-full object-cover" />
              <button aria-label={t('c.remove')} onClick={() => setFiles((x) => x.filter((_, j) => j !== i))} className="absolute end-0 top-0 grid h-7 w-7 place-items-center bg-black/60 text-xs text-white">✕</button>
            </div>
          ))}
          {files.length < 3 && (
            <label className="grid h-20 w-20 cursor-pointer place-items-center rounded-xl border border-dashed border-brand-500 text-2xl text-brand-700">＋
              <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) setFiles((x) => [...x, f]); e.target.value = ''; }} />
            </label>
          )}
        </div>
      </Card>
      <p className="text-[13px] text-muted">{t('c.supportNote')}</p>
      {err && <Banner tone="red">{err}</Banner>}
    </Page>
  );
}
