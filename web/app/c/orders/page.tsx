'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { errText } from '@/lib/api';
import { useProfile } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { isActive } from '@/lib/status';
import type { Order, OrderItem } from '@/lib/types';
import { Banner, Button, Card, Empty, Money, Page, Spinner, StatusPill } from '@/components/ui';
import { fmtDate, saveReorder } from '@/components/customer/kit';

export default function Orders() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const { session } = useProfile('customer');
  const uid = session?.user.id;
  const [list, setList] = useState<Order[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!uid) return;
    const { data, error } = await supabase.from('orders').select('*').eq('customer_id', uid).neq('status', 'DRAFT').order('created_at', { ascending: false }).limit(60);
    if (error) setErr(error.message); else { setErr(null); setList((data ?? []) as Order[]); }
  }, [uid]);
  useEffect(() => { load(); const i = setInterval(load, 20000); return () => clearInterval(i); }, [load]);

  const reorder = async (o: Order) => {
    setBusy(o.id);
    const { data, error } = await supabase.from('order_items').select('*').eq('order_id', o.id).order('position');
    setBusy(null);
    if (error) { setErr(errText(error, locale)); return; }
    saveReorder((data ?? []) as OrderItem[], o.pickup_label);
    router.push('/c/new');
  };

  const active = list?.filter((o) => isActive(o.status)) ?? [];
  const past = list?.filter((o) => !isActive(o.status)) ?? [];
  const Card_ = ({ o }: { o: Order }) => (
    <Card>
      <Link href={`/c/order/${o.id}`} className="block">
        <div className="flex items-start justify-between gap-2"><div className="min-w-0"><div className="font-bold">#{o.code}</div><div className="truncate text-sm text-muted">{o.pickup_label} → {o.dropoff_label}</div></div><StatusPill status={o.status} /></div>
        <div className="mt-2 flex items-center justify-between text-[13px] text-muted"><span>{fmtDate(o.created_at, locale)}</span>
          {o.status === 'DELIVERED' && <Money v={(o.receipt_amount ?? 0) + (o.delivery_fee ?? 0) + o.extra_fees} className="font-bold text-ink" />}</div>
      </Link>
      {!isActive(o.status) && <Button variant="secondary" className="mt-2 !min-h-11 !text-[13px]" loading={busy === o.id} onClick={() => reorder(o)}>↻ {t('c.reorder')}</Button>}
    </Card>
  );

  return (
    <Page title={t('c.myOrders')} back="/c">
      {!list && !err && <Spinner label={t('loading')} />}
      {err && <Banner tone="red">{err} <button className="font-bold underline" onClick={load}>{t('retry')}</button></Banner>}
      {list && list.length === 0 && <Empty icon="🛍️" title={t('c.noOrders')} body={t('c.noOrdersBody')} />}
      {active.length > 0 && <><h2 className="text-sm font-bold uppercase tracking-wide text-muted">{t('c.activeNow')}</h2>{active.map((o) => <Card_ key={o.id} o={o} />)}</>}
      {past.length > 0 && <><h2 className="pt-2 text-sm font-bold uppercase tracking-wide text-muted">{t('c.past')}</h2>{past.map((o) => <Card_ key={o.id} o={o} />)}</>}
    </Page>
  );
}
