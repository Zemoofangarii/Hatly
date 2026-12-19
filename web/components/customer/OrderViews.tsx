'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ReactNode, useEffect, useMemo, useState } from 'react';
import { ApiError, api, errText, orderEvent } from '@/lib/api';
import { mmss, parsePoint, secondsLeft, useNow } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { TIER, VEHICLE } from '@/lib/status';
import type { CourierCandidate, Offer, Order, OrderItem } from '@/lib/types';
import { Banner, Button, Card, CountdownRing, Field, Input, Money, Page, Pill, Row, Sheet, Spinner, Stepper, StatusPill, VehiclePill } from '@/components/ui';
import MapLazy, { MapPoint } from '@/components/MapLazy';
import { LatLng, OfflineBanner, cx, fmtDate, rememberNames, recallName, saveReorder, useSignedUrl } from './kit';
import type { OrderEv } from './orderHooks';

// Business constants mirrored from the active rules (server stays the source of truth for money).
const CANCEL_FEE_AT_SHOP = 10;
const OFFER_SEC = 45;
const DECISION_SEC = 180;
const WAIT_FEE_AFTER_MIN = 5;

export interface Ctx {
  order: Order; items: OrderItem[]; offers: (Offer & { created_at: string })[]; last: (e: string) => OrderEv | null;
  name: string | null; courierLoc: LatLng | null;
  busy: string | null; err: string | null; setErr: (s: string | null) => void;
  run: (key: string, fn: () => Promise<unknown>) => Promise<boolean>;
  reload: () => void; openCancel: () => void; openCall: () => void;
}
const pt = (o: Order, k: 'pickup' | 'dropoff'): LatLng | null => parsePoint((o as any)[`${k}_geo`]);
const PHASE: Record<string, number> = { DRAFT: 1, MATCHING: 3, AWAITING_ACCEPTANCE: 3, NO_COURIERS: 3, REASSIGNING: 3, ASSIGNED: 4, AT_SHOP: 4, SUBSTITUTION_PENDING: 4, SHOP_CLOSED_PENDING: 4, RECEIPT_APPROVAL: 4, ON_THE_WAY: 5, AT_DROPOFF: 5, NO_SHOW_REVIEW: 5, DELIVERED: 6, CANCELED: 6, FAILED: 6 };

export function Shell({ ctx, title, children, footer, showHelp = true }: { ctx: Ctx; title: string; children: ReactNode; footer?: ReactNode; showHelp?: boolean }) {
  const { t } = useI18n(); const { order } = ctx;
  return (
    <Page title={title} back="/c" right={<StatusPill status={order.status} />} step={`${String(PHASE[order.status] ?? 4).padStart(2, '0')} / ${t('c.orderWord')} #${order.code}`} footer={footer}>
      <OfflineBanner />
      {ctx.err && <Banner tone="red"><div className="flex items-start justify-between gap-2"><span>{ctx.err}</span><button onClick={() => ctx.setErr(null)} className="min-h-6 font-bold" aria-label={t('close')}>✕</button></div></Banner>}
      {children}
      {showHelp && <Link href={`/c/order/${order.id}/help`} className="block min-h-11 py-2 text-center text-sm font-semibold text-brand-800 underline">{t('c.getHelp')}</Link>}
    </Page>
  );
}

const Who = (ctx: Ctx, t: (k: string) => string) => ctx.name ?? t('c.yourCourier');

function TrackMap({ ctx, height = 200 }: { ctx: Ctx; height?: number }) {
  const { order } = ctx;
  const p = pt(order, 'pickup'), d = pt(order, 'dropoff');
  const points: MapPoint[] = [];
  if (p) points.push({ ...p, kind: 'shop' });
  if (d) points.push({ ...d, kind: 'home' });
  if (ctx.courierLoc && order.vehicle) points.push({ ...ctx.courierLoc, kind: 'courier', vehicle: order.vehicle, label: ctx.name ?? '' });
  else if (ctx.courierLoc) points.push({ ...ctx.courierLoc, kind: 'courier', label: ctx.name ?? '' });
  if (!points.length) return <div className="h-40 rounded-2xl bg-slate-100" />;
  return <Card className="overflow-hidden !p-0"><MapLazy height={height} points={points} /></Card>;
}

function ItemsCard({ items, showStatus }: { items: OrderItem[]; showStatus?: boolean }) {
  const { t } = useI18n();
  return (
    <Card>
      <div className="mb-1 text-[13px] font-bold uppercase tracking-wide text-muted">{t('c.items')}</div>
      {items.map((i) => (
        <div key={i.id} className="flex items-start justify-between gap-2 border-b border-line py-2 text-sm last:border-0">
          <div className="min-w-0"><div className={cx('font-semibold', i.status === 'skipped' && 'line-through text-muted')}>{i.qty} × {i.name}</div>
            {i.status === 'substituted' && i.substitute_name && <div className="text-[13px] text-brand-700">↔ {i.substitute_name}</div>}
            {i.note && <div className="text-[13px] text-muted">{i.note}</div>}
            {i.must_match && <div className="text-[13px] text-amber-700">{t('c.exactOnly')}</div>}</div>
          {showStatus && <Pill tone={i.status === 'bought' || i.status === 'substituted' ? 'green' : i.status === 'skipped' ? 'gray' : 'amber'}>{t(`c.item.${i.status}`)}</Pill>}
        </div>
      ))}
    </Card>
  );
}

function ContactRow({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n();
  return (
    <div className="grid grid-cols-2 gap-2">
      <Link href={`/c/order/${ctx.order.id}/chat`} className="grid min-h-12 place-items-center rounded-2xl border border-line bg-white text-sm font-bold text-brand-800">💬 {t('c.chat')}</Link>
      <button onClick={ctx.openCall} className="min-h-12 rounded-2xl border border-line bg-white text-sm font-bold text-brand-800">📞 {t('call')}</button>
    </div>
  );
}

function CourierCard({ ctx, sub }: { ctx: Ctx; sub?: string }) {
  const { t } = useI18n();
  return (
    <Card>
      <div className="flex items-center gap-3">
        <div className="grid h-12 w-12 place-items-center rounded-full bg-brand-100 text-xl">{ctx.order.vehicle ? VEHICLE[ctx.order.vehicle].icon : '🙂'}</div>
        <div className="min-w-0 flex-1"><div className="truncate font-bold">{Who(ctx, t)}</div><div className="text-[13px] text-muted">{sub}</div></div>
        <VehiclePill v={ctx.order.vehicle} />
      </div>
    </Card>
  );
}

const cashDue = (o: Order) => (o.receipt_amount ?? o.estimated_receipt ?? 0) + (o.delivery_fee ?? o.quote_fee ?? 0) + (o.extra_fees ?? 0);

function CashCard({ o, final }: { o: Order; final?: boolean }) {
  const { t } = useI18n();
  return (
    <Card tone="gray">
      <Row label={final || o.receipt_amount != null ? t('c.shopReceipt') : t('c.estReceipt')} value={<Money v={o.receipt_amount ?? o.estimated_receipt} />} />
      <Row label={t('c.deliveryFee')} value={<Money v={o.delivery_fee ?? o.quote_fee} />} />
      {o.extra_fees > 0 && <Row label={t('c.extraFees')} value={<Money v={o.extra_fees} />} />}
      <div className="my-1 border-t border-line" />
      <Row strong tone="green" label={t('c.cashDueNow')} value={<Money v={cashDue(o)} />} />
      <p className="mt-1 text-[13px] text-muted">{t('c.payCourierCash')}</p>
    </Card>
  );
}

/* ───────────────────────────── MATCHING ───────────────────────────── */
export function MatchingView({ ctx }: { ctx: Ctx }) {
  const { t, locale } = useI18n(); const { order } = ctx;
  const [data, setData] = useState<{ couriers: CourierCandidate[]; quote_fee: number } | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [changed, setChanged] = useState<{ previous_fee: number; new_fee: number; vehicle: string; courier_id: string } | null>(null);

  useEffect(() => {
    let dead = false;
    const load = async () => {
      try { const r = await api.matchCouriers(order.id); if (dead) return; setData(r); setLoadErr(null); rememberNames(r.couriers); }
      catch (e) { if (!dead) setLoadErr(errText(e, locale)); }
    };
    load();
    const i = setInterval(load, 8000);
    return () => { dead = true; clearInterval(i); };
  }, [order.id, locale]);

  const list = data?.couriers ?? [];
  const chosen = list.find((c) => c.courier_id === sel) ?? list[0];
  const lastBad = ctx.offers.find((o) => !o.is_pool && (o.status === 'declined' || o.status === 'expired') && Date.now() - new Date(o.created_at).getTime() < 5 * 60000);
  const lastBadName = lastBad ? recallName(lastBad.courier_id) ?? t('c.theCourier') : null;

  const request = (c: { courier_id: string }, fee: number) => ctx.run('req', async () => {
    try { await api.requestCourier({ order_id: order.id, courier_id: c.courier_id, accept_fee: fee }); setChanged(null); ctx.reload(); }
    catch (e) {
      if (e instanceof ApiError && e.code === 'FEE_CHANGED' && e.extra.new_fee != null && e.extra.courier_id) { setChanged(e.extra as any); return; }
      throw e;
    }
  });

  if (changed) {
    const name = recallName(changed.courier_id) ?? t('c.theCourier');
    return (
      <Shell ctx={ctx} title={t('c.quoteChangedTitle')} showHelp={false}
        footer={<><Button loading={ctx.busy === 'req'} onClick={() => request({ courier_id: changed.courier_id }, changed.new_fee)}>{t('c.acceptNewFee', { fee: changed.new_fee })}</Button>
          <Button variant="secondary" onClick={() => setChanged(null)}>{t('c.chooseAnother')}</Button></>}>
        <h2 className="text-2xl font-extrabold">{t('c.quoteChangedHead')}</h2>
        <p className="text-sm text-muted">{t('c.quoteChangedBody', { name, vehicle: VEHICLE[changed.vehicle as 'foot']?.[locale] ?? '' })}</p>
        <Card>
          <Row label={t('c.previousFee')} value={<Money v={changed.previous_fee} className="line-through text-muted" />} />
          <Row strong tone="green" label={t('c.newFee')} value={<Money v={changed.new_fee} />} />
          <Row label={t('c.difference')} value={<Money v={changed.new_fee - changed.previous_fee} />} />
        </Card>
        <Banner tone="gray">{t('c.noChargeUntil')}</Banner>
      </Shell>
    );
  }

  if (!data || list.length === 0) {
    return (
      <Shell ctx={ctx} title={t('c.searching')} footer={<Button variant="secondary" onClick={ctx.openCancel}>{t('c.cancelOrder')}</Button>}>
        <TrackMap ctx={ctx} height={170} />
        {lastBadName && <Banner tone="amber">{t('c.offerFailed', { name: lastBadName })}</Banner>}
        {loadErr && <Banner tone="red">{loadErr}</Banner>}
        <h2 className="text-2xl font-extrabold">{t('c.searchingHead')}</h2>
        <p className="text-sm text-muted">{t('c.searchingBody')}</p>
        {!data && !loadErr && <Spinner />}
        {data && <Banner tone="gray">{t('c.noneYetKeep')}</Banner>}
        <Card><Stepper steps={[t('c.stepSent'), t('c.stepFinding'), t('c.stepChoose')]} current={1} /></Card>
      </Shell>
    );
  }

  return (
    <Shell ctx={ctx} title={t('c.couriersNear')}
      footer={<>
        <Button loading={ctx.busy === 'req'} onClick={() => chosen && request(chosen, chosen.fee)}>{t('c.requestName', { name: chosen?.name ?? '', fee: chosen?.fee ?? '' })}</Button>
        <Button variant="secondary" loading={ctx.busy === 'pool'} onClick={() => ctx.run('pool', async () => { await api.requestCourier({ order_id: order.id, mode: 'pool' }); ctx.reload(); })}>{t('c.sendAll')}</Button>
        <button onClick={ctx.openCancel} className="min-h-11 w-full text-sm font-semibold text-danger">{t('c.cancelOrder')}</button></>}>
      <TrackMap ctx={ctx} height={170} />
      {lastBadName && <Banner tone="amber">{t('c.offerFailed', { name: lastBadName })}</Banner>}
      <h2 className="text-2xl font-extrabold">{t('c.chooseCourier')}</h2>
      <p className="text-sm text-muted">{t('c.chooseCourierBody')}</p>
      {list.map((c) => {
        const on = chosen?.courier_id === c.courier_id;
        return (
          <button key={c.courier_id} onClick={() => setSel(c.courier_id)} className={cx('block w-full rounded-2xl border p-4 text-start', on ? 'border-brand-500 bg-brand-50' : 'border-line bg-white')}>
            <div className="flex items-start justify-between gap-2">
              <div className="font-bold">{c.name}{c.rating != null && ` · ${c.rating.toFixed(1)} ★`}</div>
              <Money v={c.fee} className="font-bold text-brand-700" />
            </div>
            <div className="text-sm text-muted">{VEHICLE[c.vehicle][locale]} · {c.eta_min} {t('min')} {t('c.toShop')} · {c.pickup_km} {t('km')}</div>
            <Pill tone={on ? 'green' : 'gray'} className="mt-2">{on ? `✓ ${t('c.selected')}` : t('c.selectCourier')}</Pill>
          </button>
        );
      })}
      {chosen && (
        <Card tone="gray">
          <Row strong tone="green" label={t('c.estCashWith', { name: chosen.name })} value={<Money v={chosen.cash_due} />} />
          <p className="text-[13px] text-muted">{t('c.cashBreak', { items: order.estimated_receipt, fee: chosen.fee })}</p>
        </Card>
      )}
      {loadErr && <Banner tone="red">{loadErr}</Banner>}
    </Shell>
  );
}

/* ───────────────────────────── AWAITING ACCEPTANCE ───────────────────────────── */
export function AwaitingView({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n(); const now = useNow();
  const open = ctx.offers.filter((o) => o.status === 'sent');
  const exp = open.reduce((m, o) => (o.expires_at > m ? o.expires_at : m), '');
  const secs = secondsLeft(exp, now);
  const pool = open.some((o) => o.is_pool);
  const name = !pool && open[0] ? recallName(open[0].courier_id) ?? t('c.theCourier') : null;
  return (
    <Shell ctx={ctx} title={t('c.waitingTitle')} footer={<><Button variant="secondary" loading={ctx.busy === 'wd'} onClick={() => ctx.run('wd', () => orderEvent(ctx.order.id, 'withdraw_request').then(ctx.reload))}>{t('c.withdraw')}</Button></>}>
      <TrackMap ctx={ctx} height={150} />
      <Card className="text-center">
        <div className="mb-3 flex justify-center">{open.length ? <CountdownRing seconds={secs} total={OFFER_SEC} size={88} /> : <Spinner />}</div>
        <h2 className="text-xl font-extrabold">{pool ? t('c.waitingPool', { n: open.length }) : t('c.waitingFor', { name: name ?? t('c.theCourier') })}</h2>
        <p className="text-sm text-muted">{open.length && secs === 0 ? t('c.waitingChecking') : pool ? t('c.waitingPoolBody') : t('c.waitingBody', { name: name ?? t('c.theCourier') })}</p>
      </Card>
      <Banner tone="gray">{t('c.noChargeUntil')}</Banner>
    </Shell>
  );
}

/* ───────────────────────────── NO COURIERS ───────────────────────────── */
export function NoCouriersView({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n(); const router = useRouter();
  const [edit, setEdit] = useState(false);
  const doEdit = () => ctx.run('edit', async () => {
    saveReorder(ctx.items, ctx.order.pickup_label);
    await orderEvent(ctx.order.id, 'customer_cancel', { reason: 'edit_order' });
    router.replace('/c/new');
  });
  return (
    <Shell ctx={ctx} title={t('c.noCouriersTitle')} footer={<><Button loading={ctx.busy === 'retry'} onClick={() => ctx.run('retry', () => orderEvent(ctx.order.id, 'retry_search').then(ctx.reload))}>{t('c.searchAgain')}</Button>
      <Button variant="secondary" onClick={() => setEdit(true)}>{t('c.editOrder')}</Button></>}>
      <div className="grid place-items-center gap-1 py-6 text-center"><div className="text-5xl">😕</div><h2 className="text-2xl font-extrabold">{t('c.noCouriersHead')}</h2><p className="max-w-72 text-sm text-muted">{t('c.noCouriersBody')}</p></div>
      <Card tone="gray"><div className="text-sm font-bold">{t('c.tryThis')}</div><ul className="ms-5 mt-1 list-disc text-sm text-muted"><li>{t('c.tipRetry')}</li><li>{t('c.tipLighter')}</li><li>{t('c.tipCloser')}</li></ul></Card>
      <button onClick={ctx.openCancel} className="min-h-11 w-full text-sm font-semibold text-danger">{t('c.cancelOrder')}</button>
      <Sheet open={edit} onClose={() => setEdit(false)} title={t('c.editOrder')}>
        <p className="mb-4 text-sm text-muted">{t('c.editOrderBody')}</p>
        <div className="space-y-2"><Button loading={ctx.busy === 'edit'} onClick={doEdit}>{t('c.continueEditing')}</Button><Button variant="ghost" onClick={() => setEdit(false)}>{t('c.keepOrder')}</Button></div>
      </Sheet>
    </Shell>
  );
}

/* ───────────────────────────── REASSIGNING ───────────────────────────── */
export function ReassigningView({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n();
  return (
    <Shell ctx={ctx} title={t('c.reassigningTitle')} footer={<Button variant="secondary" onClick={ctx.openCancel}>{t('c.cancelOrder')}</Button>}>
      <Spinner />
      <h2 className="text-center text-2xl font-extrabold">{t('c.reassigningHead')}</h2>
      <p className="text-center text-sm text-muted">{t('c.reassigningBody')}</p>
      <Card tone="gray"><div className="text-sm">✓ {t('c.reassignNoCost')}</div><div className="text-sm">✓ {t('c.reassignItemsKept')}</div></Card>
    </Shell>
  );
}

/* ───────────────────────────── ASSIGNED / AT SHOP ───────────────────────────── */
const TIMELINE = ['ASSIGNED', 'AT_SHOP', 'ON_THE_WAY', 'AT_DROPOFF', 'DELIVERED'];
function Timeline({ status }: { status: string }) {
  const { t } = useI18n();
  const idx = Math.max(0, status === 'SUBSTITUTION_PENDING' || status === 'RECEIPT_APPROVAL' ? 1 : TIMELINE.indexOf(status));
  return <Card><Stepper steps={[t('c.tl.assigned'), t('c.tl.shop'), t('c.tl.way'), t('c.tl.door'), t('c.tl.done')]} current={idx} /></Card>;
}

export function AssignedView({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n(); const { order } = ctx; const atShop = order.status === 'AT_SHOP';
  const who = Who(ctx, t);
  return (
    <Shell ctx={ctx} title={atShop ? t('c.buyingTitle') : t('c.assignedTitle')}
      footer={<Button variant="secondary" onClick={ctx.openCancel}>{t('c.cancelOrder')}</Button>}>
      <TrackMap ctx={ctx} />
      <h2 className="text-2xl font-extrabold">{atShop ? t('c.atShopHead', { name: who }) : t('c.assignedHead', { name: who })}</h2>
      <p className="text-sm text-muted">{atShop ? t('c.atShopBody') : t('c.assignedBody', { shop: order.pickup_label })}</p>
      <CourierCard ctx={ctx} sub={`${order.delivery_fee ?? ''} ${t('egp')}`} />
      <ContactRow ctx={ctx} />
      <Timeline status={order.status} />
      <ItemsCard items={ctx.items} showStatus={atShop} />
      <CashCard o={order} />
      {atShop && <Banner tone="gray">{t('c.cancelAtShopNote', { fee: CANCEL_FEE_AT_SHOP })}</Banner>}
    </Shell>
  );
}

/* ───────────────────────────── SUBSTITUTION ───────────────────────────── */
export function SubstitutionView({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n(); const now = useNow(); const { order } = ctx;
  const it = ctx.items.find((i) => i.substitute_name && !i.substitution_response) ?? ctx.items.find((i) => i.substitute_name) ?? null;
  const start = ctx.last('propose_substitution')?.at;
  const secs = start ? secondsLeft(new Date(new Date(start).getTime() + DECISION_SEC * 1000).toISOString(), now) : DECISION_SEC;
  const delta = it?.substitute_price_delta ?? 0;
  const exact = !!it?.must_match;
  const resolve = (skipped: boolean) => ctx.run(skipped ? 'skip' : 'ok', () => orderEvent(order.id, 'resolve_substitution', { item_id: it?.id, skipped }).then(ctx.reload));
  return (
    <Shell ctx={ctx} title={t('c.subTitle')}
      footer={<>{!exact && <Button loading={ctx.busy === 'ok'} disabled={!it || !!ctx.busy} onClick={() => resolve(false)}>{t('c.approveRepl')}</Button>}
        <Button variant={exact ? 'primary' : 'secondary'} loading={ctx.busy === 'skip'} disabled={!!ctx.busy && ctx.busy !== 'skip'} onClick={() => resolve(true)}>{t('c.skipItem')}</Button></>}>
      <h2 className="text-2xl font-extrabold">{t('c.oneOut')}</h2>
      <p className="text-sm text-muted">{t('c.subBody', { name: Who(ctx, t) })}</p>
      <div className="flex items-center gap-3"><CountdownRing seconds={secs} total={DECISION_SEC} size={56} /><div className="text-sm text-muted">{t('c.subTimer', { time: mmss(secs) })}</div></div>
      {!it ? <Spinner /> : (
        <Card>
          <div className="text-[11px] font-bold uppercase text-muted">{t('c.requested')}</div>
          <div className="mb-2 border-b border-line pb-2 font-semibold">{it.qty} × {it.name}</div>
          {exact ? <Banner tone="amber" title={t('c.exactOnly')}>{t('c.exactSkipOnly')}</Banner> : (<>
            <div className="text-[11px] font-bold uppercase text-brand-700">{t('c.proposed')}</div>
            <div className="mb-2 text-lg font-bold">{it.substitute_name}</div>
            <Row label={t('c.itemChange')} value={<span>{delta >= 0 ? '+' : ''}{delta} {t('egp')}</span>} />
            <Row label={t('c.updatedReceipt')} value={<Money v={order.estimated_receipt + delta} />} />
            <Row label={t('c.feeUnchanged')} value={<Money v={order.delivery_fee ?? order.quote_fee} />} />
            <Row strong tone="green" label={t('c.updatedCash')} value={<Money v={order.estimated_receipt + delta + (order.delivery_fee ?? order.quote_fee ?? 0)} />} />
          </>)}
        </Card>
      )}
      <Card tone="gray"><div className="font-bold">{t('c.canSkip')}</div><p className="text-sm text-muted">{t('c.noBuyWithout', { name: Who(ctx, t) })}</p></Card>
      <Banner tone="gray">{t('c.timeoutSkips')}</Banner>
    </Shell>
  );
}

/* ───────────────────────────── SHOP CLOSED ───────────────────────────── */
export function ShopClosedView({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n(); const [open, setOpen] = useState(false);
  const [p, setP] = useState<LatLng | null>(null); const [label, setLabel] = useState('');
  const home = pt(ctx.order, 'dropoff'); const shop = pt(ctx.order, 'pickup');
  const go = () => ctx.run('shop', async () => { await api.changeShop(ctx.order.id, { lat: p!.lat, lng: p!.lng, label: label.trim() }); setOpen(false); ctx.reload(); });
  return (
    <Shell ctx={ctx} title={t('c.shopClosedTitle')} footer={<><Button onClick={() => setOpen(true)}>{t('c.chooseAnotherShop')}</Button>
      <Button variant="secondary" loading={ctx.busy === 'cx'} onClick={() => ctx.run('cx', () => orderEvent(ctx.order.id, 'customer_cancel', { reason: 'shop_closed' }).then(ctx.reload))}>{t('c.cancelFree')}</Button></>}>
      <div className="grid place-items-center gap-1 py-4 text-center"><div className="text-5xl">🔒</div><h2 className="text-2xl font-extrabold">{t('c.shopClosedHead', { shop: ctx.order.pickup_label })}</h2><p className="max-w-72 text-sm text-muted">{t('c.shopClosedBody', { name: Who(ctx, t) })}</p></div>
      <Banner tone="gray">{t('c.shopClosedFree')}</Banner>
      <Sheet open={open} onClose={() => setOpen(false)} title={t('c.chooseAnotherShop')}>
        <div className="space-y-3">
          <MapLazy height={220} center={shop ?? home ?? undefined} onPick={setP} points={[...(home ? [{ ...home, kind: 'home' as const }] : []), ...(p ? [{ ...p, kind: 'shop' as const }] : [])]} />
          <div className="text-[13px] text-muted">{p ? `✓ ${t('c.pinSet')}` : t('c.tapToPinShop')}</div>
          <Field label={t('c.shopName')}><Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder={t('c.shopNamePh')} /></Field>
          <Button loading={ctx.busy === 'shop'} disabled={!p || !label.trim()} onClick={go}>{t('c.confirmShop')}</Button>
        </div>
      </Sheet>
    </Shell>
  );
}

/* ───────────────────────────── RECEIPT APPROVAL ───────────────────────────── */
export function ReceiptView({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n(); const now = useNow(); const { order } = ctx;
  const photo = useSignedUrl('receipts', order.receipt_photo_path);
  const start = ctx.last('submit_receipt')?.at;
  const secs = start ? secondsLeft(new Date(new Date(start).getTime() + DECISION_SEC * 1000).toISOString(), now) : DECISION_SEC;
  const actual = order.receipt_amount ?? 0; const diff = actual - order.estimated_receipt;
  return (
    <Shell ctx={ctx} title={t('c.receiptTitle')}
      footer={<><Button loading={ctx.busy === 'ap'} disabled={!!ctx.busy && ctx.busy !== 'ap'} onClick={() => ctx.run('ap', () => orderEvent(order.id, 'approve_receipt').then(ctx.reload))}>{t('c.approveReceipt')}</Button>
        <Button variant="secondary" loading={ctx.busy === 'rj'} disabled={!!ctx.busy && ctx.busy !== 'rj'} onClick={() => ctx.run('rj', () => orderEvent(order.id, 'reject_receipt').then(ctx.reload))}>{t('c.askRecheck')}</Button>
        <Link href={`/c/order/${order.id}/help`} className="grid min-h-11 place-items-center text-sm font-semibold text-danger">{t('c.cantCancelSupport')}</Link></>}>
      <h2 className="text-2xl font-extrabold">{t('c.receiptHead')}</h2>
      <p className="text-sm text-muted">{t('c.receiptBody', { name: Who(ctx, t) })}</p>
      <div className="flex items-center gap-3"><CountdownRing seconds={secs} total={DECISION_SEC} size={56} /><div className="text-sm text-muted">{t('c.subTimer', { time: mmss(secs) })}</div></div>
      <Card>
        <Row label={t('c.estReceipt')} value={<Money v={order.estimated_receipt} />} />
        <Row strong label={t('c.actualReceipt')} value={<Money v={actual} />} />
        <Row label={t('c.difference')} value={<span className={diff > 0 ? 'text-danger' : ''}>{diff > 0 ? '+' : ''}{diff} {t('egp')}</span>} />
        <Row label={t('c.deliveryFee')} value={<Money v={order.delivery_fee} />} />
        <div className="my-1 border-t border-line" />
        <Row strong tone="green" label={t('c.cashDueNow')} value={<Money v={actual + (order.delivery_fee ?? 0)} />} />
      </Card>
      {order.receipt_photo_path && (photo ? <img src={photo} alt={t('c.receiptPhoto')} className="w-full rounded-2xl border border-line" /> : <div className="h-48 animate-pulse rounded-2xl bg-slate-100" />)}
      <Banner tone="gray">{t('c.afterApprovalNoCancel')}</Banner>
    </Shell>
  );
}

/* ───────────────────────────── ON THE WAY / AT DROPOFF / NO SHOW ───────────────────────────── */
export function OnTheWayView({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n(); const now = useNow(); const { order } = ctx;
  const atDoor = order.status === 'AT_DROPOFF';
  const arrived = ctx.last('courier_at_dropoff')?.at;
  const waited = arrived ? Math.floor((now - new Date(arrived).getTime()) / 60000) : 0;
  return (
    <Shell ctx={ctx} title={atDoor ? t('c.atDoorTitle') : t('c.onWayTitle')}>
      <TrackMap ctx={ctx} height={230} />
      <h2 className="text-2xl font-extrabold">{atDoor ? t('c.atDoorHead', { name: Who(ctx, t) }) : t('c.onWayHead', { name: Who(ctx, t) })}</h2>
      <p className="text-sm text-muted">{atDoor ? t('c.atDoorBody') : t('c.onWayBody')}</p>
      {atDoor && waited >= WAIT_FEE_AFTER_MIN && <Banner tone="amber" title={t('c.waitFeeTitle')}>{t('c.waitFeeBody', { min: WAIT_FEE_AFTER_MIN })}</Banner>}
      <CourierCard ctx={ctx} />
      <ContactRow ctx={ctx} />
      <CashCard o={order} final />
      <Banner tone="gray">{t('c.cantCancelNow')}</Banner>
    </Shell>
  );
}
export function NoShowView({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n();
  return (
    <Shell ctx={ctx} title={t('c.noShowTitle')} footer={<Link href={`/c/order/${ctx.order.id}/help`} className="grid min-h-12 place-items-center rounded-2xl bg-brand-800 font-semibold text-white">{t('c.contactSupport')}</Link>}>
      <h2 className="text-2xl font-extrabold">{t('c.noShowHead')}</h2>
      <p className="text-sm text-muted">{t('c.noShowBody', { name: Who(ctx, t) })}</p>
      <ContactRow ctx={ctx} />
      <Banner tone="amber">{t('c.noShowFee')}</Banner>
    </Shell>
  );
}

/* ───────────────────────────── DELIVERED ───────────────────────────── */
export function DeliveredView({ ctx, rated }: { ctx: Ctx; rated: boolean | null }) {
  const { t, locale } = useI18n(); const router = useRouter(); const { order } = ctx;
  const [show, setShow] = useState(false);
  const photo = useSignedUrl('receipts', show ? order.receipt_photo_path : null);
  const total = (order.receipt_amount ?? 0) + (order.delivery_fee ?? 0) + order.extra_fees;
  const again = () => { saveReorder(ctx.items, order.pickup_label); router.push('/c/new'); };
  return (
    <Shell ctx={ctx} title={t('c.deliveredTitle')} showHelp={false}
      footer={<>{rated === false && <Link href={`/c/order/${order.id}/rate`} className="grid min-h-12 place-items-center rounded-2xl bg-brand-800 font-semibold text-white">⭐ {t('c.rateCourier', { name: Who(ctx, t) })}</Link>}
        <Button variant={rated === false ? 'secondary' : 'primary'} onClick={again}>{t('c.orderAgain')}</Button>
        <Link href={`/c/order/${order.id}/help`} className="grid min-h-11 place-items-center text-sm font-semibold text-brand-800 underline">{t('c.getHelp')}</Link></>}>
      <div className="grid place-items-center gap-1 py-3 text-center"><div className="grid h-16 w-16 place-items-center rounded-full bg-brand-100 text-3xl">✓</div>
        <h2 className="text-2xl font-extrabold">{t('c.deliveredHead')}</h2>
        <p className="text-sm text-muted">{order.delivered_at ? fmtDate(order.delivered_at, locale) : ''} · {Who(ctx, t)}</p></div>
      <Card>
        <div className="mb-1 text-[13px] font-bold uppercase tracking-wide text-muted">{t('c.cashReceipt')}</div>
        <Row label={t('c.shopReceipt')} value={<Money v={order.receipt_amount ?? 0} />} />
        <Row label={t('c.deliveryFee')} value={<Money v={order.delivery_fee} />} />
        {order.extra_fees > 0 && <Row label={t('c.extraFees')} value={<Money v={order.extra_fees} />} />}
        <div className="my-1 border-t border-line" />
        <Row strong tone="green" label={t('c.totalPaidCash')} value={<Money v={total} />} />
        {order.receipt_photo_path && <button onClick={() => setShow(true)} className="mt-2 min-h-11 text-sm font-bold text-brand-800 underline">🧾 {t('c.viewReceipt')}</button>}
      </Card>
      <ItemsCard items={ctx.items} showStatus />
      {rated && <Banner tone="green">⭐ {t('c.thanksRated')}</Banner>}
      <Sheet open={show} onClose={() => setShow(false)} title={t('c.receiptPhoto')}>
        {photo ? <img src={photo} alt={t('c.receiptPhoto')} className="w-full rounded-2xl" /> : <Spinner />}
      </Sheet>
    </Shell>
  );
}

/* ───────────────────────────── CANCELED / FAILED / DRAFT ───────────────────────────── */
export function ClosedView({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n(); const router = useRouter(); const { order } = ctx; const failed = order.status === 'FAILED';
  const again = () => { saveReorder(ctx.items, order.pickup_label); router.push('/c/new'); };
  return (
    <Shell ctx={ctx} title={failed ? t('c.failedTitle') : t('c.canceledTitle')} showHelp={false}
      footer={<><Button onClick={again}>{t('c.orderAgain')}</Button><Link href={failed ? `/c/order/${order.id}/help` : '/c'} className="grid min-h-12 place-items-center rounded-2xl border border-line bg-white font-semibold text-brand-800">{failed ? t('c.contactSupport') : t('c.backHome')}</Link></>}>
      <div className="grid place-items-center gap-1 py-6 text-center"><div className="text-5xl">{failed ? '⚠️' : '✕'}</div><h2 className="text-2xl font-extrabold">{failed ? t('c.failedHead') : t('c.canceledHead')}</h2>
        <p className="max-w-72 text-sm text-muted">{failed ? t('c.failedBody') : order.cancel_fee > 0 ? t('c.canceledFeeBody', { fee: order.cancel_fee }) : t('c.canceledFree')}</p></div>
      {!failed && order.cancel_fee > 0 && <Banner tone="amber" title={`${order.cancel_fee} ${t('egp')}`}>{t('c.feeNextOrder')}</Banner>}
      <ItemsCard items={ctx.items} />
    </Shell>
  );
}

/* ───────────────────────────── CANCEL SHEET ───────────────────────────── */
export function CancelSheet({ ctx, open, onClose }: { ctx: Ctx; open: boolean; onClose: () => void }) {
  const { t } = useI18n(); const { order } = ctx;
  const [reason, setReason] = useState('');
  const atShop = order.status === 'AT_SHOP' || order.status === 'SUBSTITUTION_PENDING';
  const blocked = order.receipt_amount != null || ['RECEIPT_APPROVAL', 'ON_THE_WAY', 'AT_DROPOFF', 'NO_SHOW_REVIEW'].includes(order.status);
  const reasons = ['changedMind', 'tooExpensive', 'wrongItems', 'tooSlow', 'other'];
  const who = Who(ctx, t);
  const go = () => ctx.run('cancel', async () => { await orderEvent(order.id, 'customer_cancel', { reason: reason || undefined }); onClose(); ctx.reload(); });
  return (
    <Sheet open={open} onClose={onClose} title={t('c.cancelTitle')}>
      {blocked ? (
        <div className="space-y-3">
          <Banner tone="amber" title={t('c.cancelBlockedTitle')}>{t('c.cancelBlockedBody')}</Banner>
          <Link href={`/c/order/${order.id}/help`} className="grid min-h-12 place-items-center rounded-2xl bg-brand-800 font-semibold text-white">{t('c.contactSupport')}</Link>
          <Button variant="ghost" onClick={onClose}>{t('c.keepOrder')}</Button>
        </div>
      ) : (
        <div className="space-y-3">
          {atShop ? <Banner tone="amber" title={`${t('c.cancelFeeTitle', { name: who })}`}>{t('c.cancelFeeBody', { fee: CANCEL_FEE_AT_SHOP })}</Banner> : <Banner tone="green">{t('c.cancelFreeBody')}</Banner>}
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-muted">{t('c.cancelReason')}</div>
            {reasons.map((r) => <button key={r} onClick={() => setReason(r)} className={cx('flex min-h-11 w-full items-center gap-2 rounded-2xl border px-3 text-start text-sm', reason === r ? 'border-brand-500 bg-brand-50 font-bold' : 'border-line')}>{reason === r ? '◉' : '○'} {t(`c.reason.${r}`)}</button>)}
          </div>
          <Button variant="danger" loading={ctx.busy === 'cancel'} onClick={go}>{atShop ? t('c.cancelPay', { fee: CANCEL_FEE_AT_SHOP }) : t('c.cancelOrder')}</Button>
          <Button variant="secondary" onClick={onClose}>{t('c.keepOrder')}</Button>
        </div>
      )}
    </Sheet>
  );
}

export function CallSheet({ open, onClose, orderId }: { open: boolean; onClose: () => void; orderId: string }) {
  const { t } = useI18n();
  return (
    <Sheet open={open} onClose={onClose} title={`📞 ${t('c.callTitle')}`}>
      <p className="mb-4 text-sm text-muted">{t('c.callBody')}</p>
      <div className="space-y-2">
        <Link href={`/c/order/${orderId}/chat`} className="grid min-h-12 place-items-center rounded-2xl bg-brand-800 font-semibold text-white">💬 {t('c.chatInstead')}</Link>
        <Button variant="ghost" onClick={onClose}>{t('close')}</Button>
      </div>
    </Sheet>
  );
}
