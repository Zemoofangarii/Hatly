'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { orderEvent } from '@/lib/api';
import { parsePoint, useOrder } from '@/lib/hooks';
import { STATUS, TIER, VEHICLE } from '@/lib/status';
import { Banner, Card, Money, Pill, Row, Spinner, StatusPill, VehiclePill } from '@/components/ui';
import MapLazy from '@/components/MapLazy';
import { Avatar, ConfirmDialog, Btn, fmtDT, Guard, namesFor, ok, PageHead, Panel, SignedImg, useAdmin, useQuery, useRealtime } from '@/components/admin/kit';
import type { Status } from '@/lib/types';

const REASSIGNABLE: Status[] = ['ASSIGNED', 'AT_SHOP', 'ON_THE_WAY'];
const CANCELABLE: Status[] = ['MATCHING', 'AWAITING_ACCEPTANCE', 'NO_COURIERS', 'ASSIGNED', 'AT_SHOP', 'SUBSTITUTION_PENDING', 'SHOP_CLOSED_PENDING', 'RECEIPT_APPROVAL', 'ON_THE_WAY', 'AT_DROPOFF', 'NO_SHOW_REVIEW', 'REASSIGNING'];
type Act = null | { event: string; payload?: Record<string, unknown>; title: string; body?: string; danger?: boolean; reason?: 'required' | 'optional' };

export default function OrderDetail() {
  const { id } = useParams<{ id: string }>();
  const { t, locale } = useI18n(); const { hasRole } = useAdmin();
  const { order, items, error, reload } = useOrder(id);
  const extra = useQuery(async () => {
    const [events, messages, loc] = await Promise.all([
      ok<any[]>(supabase.from('order_events').select('*').eq('order_id', id).order('at', { ascending: true })),
      ok<any[]>(supabase.from('messages').select('*').eq('order_id', id).order('created_at', { ascending: true })),
      order?.courier_id ? ok<any[]>(supabase.from('courier_locations').select('*').eq('courier_id', order.courier_id)) : Promise.resolve([] as any[]),
    ]);
    const courier = order?.courier_id ? (await ok<any[]>(supabase.from('couriers').select('id, vehicle, rating_avg, trips_total').eq('id', order.courier_id)))[0] : null;
    const names = await namesFor([order?.customer_id, order?.courier_id, ...events.map((e) => e.actor_id), ...messages.map((m) => m.sender_id)]);
    return { events, messages, loc: loc[0] ?? null, names, courier };
  }, [id, order?.updated_at, order?.courier_id], 12000);
  useRealtime(['order_events', 'messages'], extra.reload, `od-${id}`);
  const [act, setAct] = useState<Act>(null);

  if (error) return <Banner tone="red">{error}</Banner>;
  if (!order) return <Spinner label={t('loading')} />;
  const x = extra.data; const names = x?.names ?? {};
  const s = order.status; const canAct = hasRole('ops', 'support');
  const pickup = parsePoint((order as any).pickup_geo), drop = parsePoint((order as any).dropoff_geo), cl = x?.loc ? parsePoint(x.loc.geo) : null;
  const points = [
    ...(pickup ? [{ ...pickup, kind: 'shop' as const, label: t('a.pickup') }] : []), ...(drop ? [{ ...drop, kind: 'home' as const, label: t('a.dropoff') }] : []),
    ...(cl && x?.courier ? [{ ...cl, kind: 'courier' as const, vehicle: x.courier.vehicle, label: names[order.courier_id!] ?? '' }] : []),
  ];
  const route: [number, number][] = pickup && drop ? [[pickup.lat, pickup.lng], [drop.lat, drop.lng]] : [];
  const receipt = order.receipt_amount ?? 0; const fee = order.delivery_fee ?? order.quote_fee ?? 0;
  const cash = receipt + fee + order.extra_fees + order.tip;
  const hatlyNet = (order.commission ?? 0) - order.platform_subsidy;
  const run = async (reason: string) => { if (!act) return; await orderEvent(id, act.event, { ...act.payload, ...(reason ? { reason } : {}) }); reload(); extra.reload(); };

  return (
    <Guard section="orders">
      <PageHead title={<span className="flex items-center gap-3"><Link href="/admin/orders" className="text-muted">{locale === 'ar' ? '→' : '←'}</Link><span className="font-mono">{order.code}</span><StatusPill status={s} /></span>}
        sub={`${t('a.created')} ${fmtDT(order.created_at, locale)} · ${order.distance_km} ${t('km')} · ${locale === 'ar' ? TIER[order.tier].ar : TIER[order.tier].en}`}
        right={<VehiclePill v={order.vehicle} />} />
      <div className="grid grid-cols-[320px_minmax(0,1fr)_340px] gap-5">
        {/* timeline */}
        <Panel title={t('a.timeline')}>
          <ol className="relative space-y-4 border-s border-line ps-5">
            {(x?.events ?? []).map((e) => (
              <li key={e.id} className="relative">
                <span className="absolute -start-[25px] top-1 h-2.5 w-2.5 rounded-full bg-brand-600" />
                <div className="text-sm font-bold">{e.event}</div>
                <div className="text-xs text-muted">{e.actor}{e.actor_id && names[e.actor_id] ? ` · ${names[e.actor_id]}` : ''} · {fmtDT(e.at, locale)}</div>
                {(e.from_status || e.to_status) && <div className="mt-0.5 text-xs">{e.from_status ? STATUS[e.from_status as Status][locale] : '—'} → {e.to_status ? STATUS[e.to_status as Status][locale] : '—'}</div>}
                {e.payload && Object.keys(e.payload).length > 0 && <pre className="mt-1 max-h-24 overflow-auto rounded-lg bg-slate-50 p-2 text-[11px] text-muted" dir="ltr">{JSON.stringify(e.payload)}</pre>}
              </li>
            ))}
            {extra.loading && <Spinner />}
          </ol>
        </Panel>

        {/* centre */}
        <div className="space-y-5">
          <Panel title={t('a.items')} pad={false}>
            <ul className="divide-y divide-line">
              {items.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                  <div><div className="font-semibold">{i.qty}× {i.name}{i.must_match && <Pill tone="amber" className="ms-2">{t('a.exact')}</Pill>}</div>
                    {i.note && <div className="text-xs text-muted">{i.note}</div>}
                    {i.substitute_name && <div className="text-xs text-amber-700">↪ {i.substitute_name} ({i.substitute_price_delta ?? 0}) · {i.substitution_response ?? '…'}</div>}</div>
                  <div className="flex items-center gap-2"><span className="text-xs text-muted">{t('a.est')} <Money v={i.est_price} /></span>{i.actual_price != null && <b><Money v={i.actual_price} /></b>}<Pill tone={i.status === 'bought' ? 'green' : i.status === 'skipped' ? 'gray' : i.status === 'substituted' ? 'amber' : 'blue'}>{t(`a.item.${i.status}`)}</Pill></div>
                </li>
              ))}
              {!items.length && <li className="px-5 py-6 text-center text-sm text-muted">{t('noData')}</li>}
            </ul>
          </Panel>
          <div className="grid grid-cols-2 gap-5">
            <Panel title={t('a.receipt')}><SignedImg bucket="receipts" path={order.receipt_photo_path} alt="receipt" />{order.receipt_amount != null && <div className="mt-2 text-sm font-bold"><Money v={order.receipt_amount} /></div>}</Panel>
            <Panel title={t('a.cash')}>
              <Row label={t('a.receiptAmt')} value={<Money v={order.receipt_amount ?? null} />} />
              <Row label={t('a.deliveryFee')} value={<Money v={fee} />} />
              <Row label={t('a.extraFees')} value={<Money v={order.extra_fees} />} />
              <Row label={t('a.tip')} value={<Money v={order.tip} />} />
              {order.cancel_fee > 0 && <Row label={t('a.cancelFee')} value={<Money v={order.cancel_fee} />} />}
              <div className="my-1 border-t border-line" />
              <Row label={t('a.customerCash')} value={<Money v={cash} />} strong />
              <Row label={t('a.courierPayout')} value={<Money v={order.courier_payout} />} />
              <Row label={t('a.commission')} value={<Money v={order.commission} />} />
              <Row label={t('a.subsidy')} value={<Money v={order.platform_subsidy} />} />
              <Row label={t('a.hatlyNet')} value={<Money v={hatlyNet} />} tone="green" strong />
            </Panel>
          </div>
          <Panel title={t('a.route')} pad={false}><div className="p-3"><MapLazy points={points} route={route} height={280} /></div>
            <div className="grid grid-cols-2 gap-3 px-5 pb-4 text-sm"><div><div className="text-xs text-muted">{t('a.pickup')}</div>{order.pickup_label}</div><div><div className="text-xs text-muted">{t('a.dropoff')}</div>{order.dropoff_label}{order.delivery_note && <div className="text-xs text-muted">“{order.delivery_note}”</div>}</div></div>
          </Panel>
        </div>

        {/* right */}
        <div className="space-y-5">
          <Panel title={t('a.customer')}><div className="flex items-center gap-3"><Avatar name={names[order.customer_id]} /><div className="min-w-0 flex-1"><div className="font-bold">{names[order.customer_id] ?? '—'}</div><Link className="text-xs font-semibold text-brand-700" href={`/admin/customers/${order.customer_id}`}>{t('a.viewProfile')}</Link></div></div></Panel>
          <Panel title={t('a.courier')}>
            {order.courier_id ? <div className="flex items-center gap-3"><Avatar name={names[order.courier_id]} /><div className="min-w-0 flex-1"><div className="font-bold">{names[order.courier_id] ?? '—'}</div><div className="text-xs text-muted">{x?.courier ? `${VEHICLE[x.courier.vehicle as keyof typeof VEHICLE].icon} ★ ${x.courier.rating_avg ?? '—'} · ${x.courier.trips_total} ${t('a.trips')}` : ''}</div><Link className="text-xs font-semibold text-brand-700" href={`/admin/couriers/${order.courier_id}`}>{t('a.viewProfile')}</Link></div></div>
              : <div className="text-sm text-muted">{t('a.noCourier')}</div>}
            <p className="mt-3 text-[11px] text-muted">🔒 {t('a.noPhones')}</p>
          </Panel>
          <Panel title={t('a.chat')} pad={false}>
            <ul className="max-h-72 space-y-2 overflow-y-auto p-4 text-sm">
              {(x?.messages ?? []).map((m) => <li key={m.id} className={`rounded-xl px-3 py-2 ${m.sender_id === order.customer_id ? 'bg-slate-100' : 'bg-brand-50'}`}><div className="text-[11px] font-bold text-muted">{names[m.sender_id] ?? '—'} · {fmtDT(m.created_at, locale)}</div>{m.body}</li>)}
              {!(x?.messages ?? []).length && <li className="py-4 text-center text-muted">{t('a.noMessages')}</li>}
            </ul>
          </Panel>
          {canAct && (
            <Panel title={t('a.actions')}>
              <div className="space-y-2">
                {s === 'RECEIPT_APPROVAL' && <Btn className="!w-full" onClick={() => setAct({ event: 'approve_receipt', title: t('a.approveReceipt'), body: t('a.approveReceiptBody') })}>🧾 {t('a.approveReceipt')}</Btn>}
                {s === 'REASSIGNING' && <Btn className="!w-full" onClick={() => setAct({ event: 'reassign', title: t('a.reassignNow'), body: t('a.reassignNowBody') })}>🔁 {t('a.reassignNow')}</Btn>}
                {s === 'NO_SHOW_REVIEW' && <div className="grid grid-cols-2 gap-2">
                  <Btn onClick={() => setAct({ event: 'resolve_no_show', payload: { outcome: 'delivered' }, title: t('a.noShowDelivered'), body: t('a.noShowDeliveredBody') })}>✅ {t('a.noShowDelivered')}</Btn>
                  <Btn variant="secondary" onClick={() => setAct({ event: 'resolve_no_show', payload: { outcome: 'failed' }, title: t('a.noShowFailed'), body: t('a.noShowFailedBody'), danger: true })}>✖ {t('a.noShowFailed')}</Btn></div>}
                {!['RECEIPT_APPROVAL', 'REASSIGNING', 'NO_SHOW_REVIEW'].includes(s) && !REASSIGNABLE.includes(s) && !CANCELABLE.includes(s) && <div className="text-sm text-muted">{t('a.noActions')}</div>}
              </div>
              {(REASSIGNABLE.includes(s) || CANCELABLE.includes(s)) && (
                <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3">
                  <div className="mb-2 text-xs font-bold uppercase tracking-wide text-red-800">⚠️ {t('a.dangerZone')}</div>
                  <div className="space-y-2">
                    {REASSIGNABLE.includes(s) && <Btn variant="secondary" className="!w-full !border-red-300 !text-red-800" onClick={() => setAct({ event: 'admin_reassign', title: t('a.reassignCourier'), body: t('a.reassignCourierBody'), danger: true, reason: 'optional' })}>🔁 {t('a.reassignCourier')}</Btn>}
                    {CANCELABLE.includes(s) && <Btn variant="danger" className="!w-full" onClick={() => setAct({ event: 'admin_cancel', title: t('a.cancelOrder'), body: t('a.cancelOrderBody'), danger: true, reason: 'required' })}>✖ {t('a.cancelOrder')}</Btn>}
                  </div>
                </div>
              )}
              <Link href={`/admin/issues?order=${order.id}`} className="mt-3 block text-center text-xs font-bold text-brand-700">🛟 {t('a.viewIssues')}</Link>
            </Panel>
          )}
        </div>
      </div>
      <ConfirmDialog open={!!act} onClose={() => setAct(null)} title={act?.title} body={act?.body} danger={act?.danger} reason={act?.reason} onConfirm={run} />
    </Guard>
  );
}
