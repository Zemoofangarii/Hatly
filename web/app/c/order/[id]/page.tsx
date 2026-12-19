'use client';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { errText } from '@/lib/api';
import { useOrder, useProfile } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { Banner, Button, Page, Spinner } from '@/components/ui';
import { useCourierLocation, useCourierName, useOrderEvents, useOrderOffers } from '@/components/customer/orderHooks';
import {
  AssignedView, AwaitingView, CallSheet, CancelSheet, ClosedView, Ctx, DeliveredView, MatchingView, NoCouriersView, NoShowView,
  OnTheWayView, ReassigningView, ReceiptView, Shell, ShopClosedView, SubstitutionView,
} from '@/components/customer/OrderViews';

export default function OrderPage() {
  const { id } = useParams<{ id: string }>();
  const { t, locale } = useI18n();
  const { session } = useProfile('customer');
  const { order, items, error, reload } = useOrder(id);
  const offers = useOrderOffers(id);
  const { last } = useOrderEvents(id);
  const name = useCourierName(order?.courier_id, order?.id);
  const active = !!order && !['DELIVERED', 'CANCELED', 'FAILED', 'DRAFT'].includes(order.status);
  const courierLoc = useCourierLocation(order?.courier_id, active && ['ASSIGNED', 'AT_SHOP', 'ON_THE_WAY', 'AT_DROPOFF'].includes(order?.status ?? ''));
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [cancel, setCancel] = useState(false); const [call, setCall] = useState(false);
  const [rated, setRated] = useState<boolean | null>(null);

  const run = useCallback(async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key); setErr(null);
    try { await fn(); setBusy(null); return true; }
    catch (e) { setErr(errText(e, locale)); setBusy(null); reload(); return false; }
  }, [locale, reload]);

  useEffect(() => {
    if (order?.status !== 'DELIVERED' || !session) return;
    supabase.from('ratings').select('order_id').eq('order_id', id).eq('from_id', session.user.id).maybeSingle().then(({ data }) => setRated(!!data));
  }, [order?.status, id, session]);

  if (error && !order) {
    return <Page title={t('c.orderWord')} back="/c"><Banner tone="red">{error}</Banner><Button onClick={reload}>{t('retry')}</Button></Page>;
  }
  if (!order) return <Page title={t('c.orderWord')} back="/c"><Spinner label={t('loading')} /></Page>;

  const ctx: Ctx = { order, items, offers, last, name, courierLoc, busy, err, setErr, run, reload, openCancel: () => setCancel(true), openCall: () => setCall(true) };
  let view;
  switch (order.status) {
    case 'MATCHING': view = <MatchingView ctx={ctx} />; break;
    case 'AWAITING_ACCEPTANCE': view = <AwaitingView ctx={ctx} />; break;
    case 'NO_COURIERS': view = <NoCouriersView ctx={ctx} />; break;
    case 'REASSIGNING': view = <ReassigningView ctx={ctx} />; break;
    case 'ASSIGNED': case 'AT_SHOP': view = <AssignedView ctx={ctx} />; break;
    case 'SUBSTITUTION_PENDING': view = <SubstitutionView ctx={ctx} />; break;
    case 'SHOP_CLOSED_PENDING': view = <ShopClosedView ctx={ctx} />; break;
    case 'RECEIPT_APPROVAL': view = <ReceiptView ctx={ctx} />; break;
    case 'ON_THE_WAY': case 'AT_DROPOFF': view = <OnTheWayView ctx={ctx} />; break;
    case 'NO_SHOW_REVIEW': view = <NoShowView ctx={ctx} />; break;
    case 'DELIVERED': view = <DeliveredView ctx={ctx} rated={rated} />; break;
    case 'CANCELED': case 'FAILED': view = <ClosedView ctx={ctx} />; break;
    default: view = <Shell ctx={ctx} title={t('c.preparing')} showHelp={false}><Spinner label={t('c.preparing')} /></Shell>;
  }
  return <>{view}<CancelSheet ctx={ctx} open={cancel} onClose={() => setCancel(false)} /><CallSheet open={call} onClose={() => setCall(false)} orderId={order.id} /></>;
}
