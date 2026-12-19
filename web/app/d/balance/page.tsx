'use client';
import { useEffect, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { Banner, Card, Empty, Money, Page, Pill, Row, Spinner } from '@/components/ui';
import { useCourier } from '@/components/courier/ctx';
import { BottomNav } from '@/components/courier/Nav';

interface Entry { id: number; type: string; amount: number; owed: number; memo: string | null; method: string | null; order_id: string | null; at: string }
const TONE: Record<string, 'green' | 'amber' | 'red' | 'gray' | 'blue'> = { COMMISSION: 'amber', COD_COLLECTED: 'gray', PLATFORM_CREDIT: 'green', SETTLEMENT: 'green', ADJUSTMENT: 'blue', REFUND_CLAWBACK: 'red' };

export default function Balance() {
  const { t, locale } = useI18n(); const c = useCourier();
  const [list, setList] = useState<Entry[] | null>(null); const [tab, setTab] = useState<'all' | 'settle'>('all');
  useEffect(() => { supabase.from('courier_ledger').select('id,type,amount,owed,memo,method,order_id,at').eq('courier_id', c.userId).order('at', { ascending: false }).limit(100).then(({ data }) => setList((data ?? []) as Entry[])); }, [c.userId, c.owed]);
  const limit = c.rules.courierDebtLimit; const pct = Math.min(100, Math.round((c.owed / limit) * 100));
  const shown = (list ?? []).filter((e) => (tab === 'settle' ? e.type === 'SETTLEMENT' : true));
  const date = (iso: string) => new Date(iso).toLocaleString(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return (
    <Page title={t('d.balanceTitle')} back="/d/earnings" footer={<BottomNav />}>
      {c.blocked && <Banner tone="red" title={t('d.blockedTitle')}>{t('d.blockedBody', { n: c.owed })}</Banner>}
      <Card className="space-y-3">
        <div className="text-sm text-muted">{t('d.owedToHatly')}</div>
        <Money v={c.owed} className="block text-4xl font-extrabold" />
        <div className="h-3 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${pct >= 100 ? 'bg-danger' : pct >= 70 ? 'bg-amber-brand' : 'bg-brand-600'}`} style={{ width: `${pct}%` }} /></div>
        <div className="flex justify-between text-[13px] text-muted"><span>{c.owed} / {limit} {t('egp')}</span><span>{pct >= 100 ? t('d.limitReached') : t('d.untilBlocked', { n: limit - c.owed })}</span></div>
        <p className="text-[13px] text-muted">{t('d.owedExplain')}</p>
      </Card>

      <Card className="space-y-2">
        <h2 className="font-bold">{t('d.howToPay')}</h2>
        <Row label={`🏢 ${t('d.payOffice')}`} value={<span className="text-[13px]">{t('d.payOfficeHours')}</span>} />
        <Row label="⚡ InstaPay" value={<span dir="ltr" className="text-[13px]">hatly@instapay</span>} />
        <Row label={`📱 ${t('d.payWallet')}`} value={<span dir="ltr" className="text-[13px]">01X XXXX XXXX</span>} />
        <p className="text-[13px] text-muted">{t('d.payNote')}</p>
      </Card>

      <div className="flex gap-2">{(['all', 'settle'] as const).map((k) => <button key={k} onClick={() => setTab(k)} className={`min-h-10 rounded-full px-4 text-sm font-semibold ${tab === k ? 'bg-brand-800 text-white' : 'border border-line bg-white'}`}>{k === 'all' ? t('d.ledger') : t('d.settlements')}</button>)}</div>
      {!list && <Spinner label={t('loading')} />}
      {list && shown.length === 0 && <Empty icon="📒" title={t('noData')} />}
      {shown.length > 0 && <Card className="divide-y divide-line !p-0">{shown.map((e) => (
        <div key={e.id} className="flex items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1"><Pill tone={TONE[e.type] ?? 'gray'}>{t(`d.lt_${e.type}`)}</Pill><div className="mt-1 text-[13px] text-muted">{date(e.at)}{e.method ? ` · ${e.method}` : ''}{e.memo ? ` · ${e.memo}` : ''}</div></div>
          <div className="text-end"><div className="font-bold">{e.amount.toLocaleString('en-US')} {t('egp')}</div>{e.owed !== 0 && <div className={`text-[13px] font-semibold ${e.owed > 0 ? 'text-amber-700' : 'text-brand-700'}`}>{e.owed > 0 ? '+' : ''}{e.owed} {t('d.owedShort')}</div>}</div>
        </div>))}</Card>}
    </Page>
  );
}
