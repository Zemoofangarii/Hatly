'use client';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { STATUS, TIER } from '@/lib/status';
import type { Order } from '@/lib/types';
import { Banner, Button, Card, Empty, Money, Page, Row, Sheet, Spinner, StatusPill, Textarea } from '@/components/ui';
import { useCourier } from '@/components/courier/ctx';
import { BottomNav } from '@/components/courier/Nav';
import { useEvents } from '@/components/courier/orderHooks';
import { basePayout, cashToCollect, fmtTime } from '@/components/courier/util';

export default function Trip() {
  const { id } = useParams<{ id: string }>();
  const { t, locale } = useI18n(); const c = useCourier();
  const [o, setO] = useState<Order | null | undefined>(undefined);
  const [photo, setPhoto] = useState<string | null>(null);
  const [report, setReport] = useState(false); const [text, setText] = useState(''); const [sent, setSent] = useState<boolean | null>(null); const [busy, setBusy] = useState(false);
  const events = useEvents(id, o?.updated_at);
  useEffect(() => {
    supabase.from('orders').select('*').eq('id', id).eq('courier_id', c.userId).maybeSingle().then(async ({ data }) => {
      setO((data as Order | null) ?? null);
      if (data?.receipt_photo_path) { const s = await supabase.storage.from('receipts').createSignedUrl(data.receipt_photo_path, 600); setPhoto(s.data?.signedUrl ?? null); }
    });
  }, [id, c.userId]);
  const send = async () => {
    setBusy(true);
    const { error } = await supabase.from('issues').insert({ order_id: id, reporter_id: c.userId, type: 'other', details: text.trim() || 'trip problem' });
    setBusy(false); setSent(!error);
  };
  if (o === undefined) return <Page title={t('d.tripDetails')} back="/d/earnings"><Spinner label={t('loading')} /></Page>;
  if (!o) return <Page title={t('d.tripDetails')} back="/d/earnings"><Empty icon="🚫" title={t('d.orderGone')} /></Page>;
  const bonus = Math.max(0, (o.courier_payout ?? 0) - basePayout(o.delivery_fee ?? 0, c.rules));
  return (
    <Page title={<span dir="ltr">#{o.code}</span>} back="/d/earnings" footer={<BottomNav />}>
      <Card className="space-y-1">
        <div className="flex items-center justify-between"><StatusPill status={o.status} />{o.delivered_at && <span className="text-[13px] text-muted">{new Date(o.delivered_at).toLocaleString(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US')}</span>}</div>
        <div className="pt-1 font-bold">{o.pickup_label}</div><div className="text-sm text-muted">→ {o.dropoff_label}</div>
        <div className="pt-1 text-[13px] text-muted">{o.distance_km} {t('km')} · {locale === 'ar' ? TIER[o.tier].ar : TIER[o.tier].en}{o.weight_kg ? ` · ~${o.weight_kg} kg` : ''}</div>
      </Card>
      <Card>
        <Row label={t('d.deliveryFee')} value={<Money v={o.delivery_fee} />} />
        <Row label={t('d.commissionOwed')} value={<Money v={o.commission} />} />
        {bonus > 0 && <Row label={t('d.farBonusRow')} value={<Money v={bonus} />} />}
        {o.tip > 0 && <Row label={t('d.tip')} value={<Money v={o.tip} />} />}
        <Row label={t('d.yourPayout')} value={<Money v={o.courier_payout} />} strong tone="green" />
        <Row label={t('d.cashCollectedInfo')} value={<Money v={cashToCollect(o) + o.tip} />} />
      </Card>
      {photo && <Card className="space-y-2"><div className="font-bold">{t('d.receiptPhoto')}</div><img src={photo} alt="" className="w-full rounded-xl" /></Card>}
      <Card className="space-y-2">
        <h2 className="font-bold">{t('d.timeline')}</h2>
        {events.filter((e) => e.to_status).map((e) => <div key={e.id} className="flex items-center justify-between text-sm"><span>{e.to_status ? (locale === 'ar' ? STATUS[e.to_status as keyof typeof STATUS]?.ar : STATUS[e.to_status as keyof typeof STATUS]?.en) : e.event}</span><span className="text-[13px] text-muted">{fmtTime(e.at, locale)}</span></div>)}
      </Card>
      <Button variant="secondary" onClick={() => { setReport(true); setSent(null); setText(''); }}>⚠️ {t('d.reportTrip')}</Button>
      <Sheet open={report} onClose={() => setReport(false)} title={t('d.reportTrip')}>
        {sent ? <div className="space-y-3"><Banner tone="green">{t('d.reportSent')}</Banner><Button onClick={() => setReport(false)}>{t('close')}</Button></div> : (
          <div className="space-y-3"><Textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('d.reportPlaceholder')} />{sent === false && <Banner tone="red">{t('d.sendFailed')}</Banner>}<Button loading={busy} onClick={send}>{t('submit')}</Button></div>)}
      </Sheet>
    </Page>
  );
}
