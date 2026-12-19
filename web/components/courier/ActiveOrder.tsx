'use client';
import Link from 'next/link';
import { ReactNode, useEffect, useMemo, useState } from 'react';
import { errText, orderEvent } from '@/lib/api';
import { mmss, parsePoint, secondsLeft, useNow, useOrder } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import type { Order, OrderItem } from '@/lib/types';
import { Banner, Button, Card, Empty, Field, Input, Money, Page, Row, Sheet, Spinner, StatusPill, Textarea } from '@/components/ui';
import MapLazy from '@/components/MapLazy';
import type { MapPoint } from '@/components/MapLazy';
import { useCourier } from './ctx';
import ChatSheet from './ChatSheet';
import PhotoPick from './PhotoPick';
import Sos from './Sos';
import { lastEvent, useEvents, useOnlineStatus, useSessionState } from './orderHooks';
import { allowedReceipt, cashToCollect, navUrl, startOfDay, uploadPhoto, vibrate } from './util';

type Local = Record<string, 'bought' | 'skipped' | 'proposed'>;
type SheetKind = null | 'more' | 'cancel' | 'chat' | 'call' | 'deliver' | 'report' | { sub: OrderItem };
const CANCEL_STATES = ['ASSIGNED', 'AT_SHOP', 'SUBSTITUTION_PENDING', 'SHOP_CLOSED_PENDING'];
const CANCEL_REASONS = ['vehicle', 'unsafe', 'emergency', 'other'] as const;

export default function ActiveOrder({ id }: { id: string }) {
  const { t, locale } = useI18n();
  const c = useCourier(); const now = useNow(); const online = useOnlineStatus();
  const { order, items, error, reload } = useOrder(id);
  const events = useEvents(id, order?.updated_at);
  const [local, setLocal] = useSessionState<Local>(`hatly-items-${id}`, {});
  const [calls, setCalls] = useSessionState<number>(`hatly-calls-${id}`, 0);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [amount, setAmount] = useState(''); const [photo, setPhoto] = useState<File | null>(null);

  const run = async (event: string, payload: Record<string, unknown> = {}) => {
    setBusy(true); setErr(null);
    try { await orderEvent(id, event, payload); await Promise.all([reload(), c.reload()]); vibrate(40); return true; }
    catch (e: any) { setErr(errText(e, locale)); if (e?.code === 'INVALID_STATE') await reload(); return false; }
    finally { setBusy(false); }
  };

  const pickup = useMemo(() => parsePoint((order as any)?.pickup_geo), [order]);
  const dropoff = useMemo(() => parsePoint((order as any)?.dropoff_geo), [order]);

  if (!order && !error) return <Page title={t('d.order')} back="/d"><Spinner label={t('loading')} /></Page>;
  if (!order || (order.courier_id !== c.userId && !['DELIVERED', 'CANCELED', 'FAILED'].includes(order.status))) {
    return <Page title={t('d.order')} back="/d"><Empty icon="🚫" title={t('d.orderGone')} body={t('d.orderGoneBody')} /><Link href="/d"><Button>{t('d.backToRadar')}</Button></Link></Page>;
  }
  const o = order as Order; const st = o.status;
  if (st === 'DELIVERED') return <Delivered order={o} />;
  if (st === 'CANCELED' || st === 'FAILED') return <Closed order={o} />;

  const toShop = ['ASSIGNED', 'AT_SHOP', 'SUBSTITUTION_PENDING', 'SHOP_CLOSED_PENDING', 'RECEIPT_APPROVAL'].includes(st);
  const target = toShop ? pickup : dropoff;
  const points: MapPoint[] = [];
  if (c.pos) points.push({ ...c.pos, kind: 'courier', vehicle: c.courier.vehicle });
  if (pickup) points.push({ ...pickup, kind: 'shop', label: o.pickup_label });
  if (dropoff) points.push({ ...dropoff, kind: 'home', label: o.dropoff_label });
  const route: [number, number][] | undefined = c.pos && target ? [[c.pos.lat, c.pos.lng], [target.lat, target.lng]] : undefined;
  const payout = o.courier_payout ?? 0;
  const collect = cashToCollect(o);
  const receiptExists = o.receipt_amount != null;

  // items: server status wins; otherwise what the courier ticked on this device
  const itemState = (it: OrderItem): string => (it.status !== 'pending' ? it.status : local[it.id] ?? 'pending');
  const resolved = items.every((it) => ['bought', 'skipped', 'substituted'].includes(itemState(it)));
  const subtotal = items.reduce((s, it) => { const k = itemState(it); return s + (k === 'bought' ? it.est_price ?? 0 : k === 'substituted' ? (it.est_price ?? 0) + (it.substitute_price_delta ?? 0) : 0); }, 0);

  // receipt
  const amt = amount === '' ? NaN : Math.round(Number(amount));
  const est = o.estimated_receipt;
  const needPhoto = !Number.isNaN(amt) && (amt >= c.rules.receiptPhotoThreshold || (est > 0 && amt > est));
  const needApproval = !Number.isNaN(amt) && amt > allowedReceipt(est, c.rules);
  const submitReceipt = async () => {
    setBusy(true); setErr(null);
    try {
      let photo_path: string | undefined;
      if (photo) photo_path = await uploadPhoto('receipts', id, 'receipt', photo);
      const bought = items.filter((it) => itemState(it) === 'bought').map((it) => it.id);
      const skipped = items.filter((it) => itemState(it) === 'skipped').map((it) => it.id);
      await orderEvent(id, 'submit_receipt', { amount: amt, photo_path, bought, skipped });
      setPhoto(null); setAmount(''); await Promise.all([reload(), c.reload()]);
    } catch (e: any) { setErr(errText(e, locale)); if (e?.code === 'INVALID_STATE') await reload(); }
    finally { setBusy(false); }
  };

  const evAt = (name: string) => lastEvent(events, name)?.at ?? o.updated_at;
  const header = (
    <div className="flex items-center gap-2">
      <button onClick={() => setSheet('chat')} aria-label="chat" className="grid h-10 w-10 place-items-center rounded-full border border-line bg-white text-lg">💬</button>
      <button onClick={() => setSheet('call')} aria-label="call" className="grid h-10 w-10 place-items-center rounded-full bg-brand-100 text-lg">📞</button>
    </div>
  );

  let cta: ReactNode = null;
  if (st === 'ASSIGNED') cta = <Button loading={busy} onClick={() => run('courier_arrived')}>{t('d.arrivedShop')}</Button>;
  else if (st === 'AT_SHOP') cta = <Button loading={busy} disabled={!resolved || Number.isNaN(amt) || amt <= 0 || (needPhoto && !photo)} onClick={submitReceipt}>{t('d.submitReceipt')}</Button>;
  else if (st === 'ON_THE_WAY') cta = <Button loading={busy} onClick={() => run('courier_at_dropoff')}>{t('d.arrivedCustomer')}</Button>;
  else if (st === 'AT_DROPOFF') cta = <Button loading={busy} onClick={() => setSheet('deliver')}>{t('d.handedOver', { n: collect })}</Button>;
  const footer = cta && (
    <>
      {!online && <div className="text-center text-[13px] font-semibold text-danger">{t('d.offlineQueue')}</div>}
      {err && <div className="text-center text-[13px] font-medium text-danger">{err}</div>}
      {cta}
    </>
  );

  return (
    <Page title={<span><span dir="ltr">#{o.code}</span> <span className="text-[13px] font-semibold text-muted">· {t('d.payout')} {payout} {t('egp')}</span></span>} back="/d" right={header} footer={footer}>
      {!online && <Banner tone="amber">{t('d.connLost')}</Banner>}
      {c.gps === 'denied' && <Banner tone="amber">{t('d.gpsDeniedBody')}</Banner>}
      <div className="flex items-center justify-between"><StatusPill status={st} /><span className="text-[13px] text-muted">{t('d.trackerStep', { n: step(st), total: 4 })}</span></div>

      {['ASSIGNED', 'AT_SHOP', 'ON_THE_WAY', 'AT_DROPOFF'].includes(st) && (
        <>
          <MapLazy height={170} points={points} route={route} />
          <Card className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-[13px] text-muted">{toShop ? t('d.shop') : t('d.customerArea')}</div>
              <div className="truncate font-bold">{toShop ? o.pickup_label : o.dropoff_label}</div>
              {!toShop && o.delivery_note && <div className="mt-1 text-sm text-muted">📝 {o.delivery_note}</div>}
            </div>
            {target && <a href={navUrl(target)} target="_blank" rel="noreferrer" className="grid min-h-11 place-items-center rounded-xl bg-brand-800 px-4 text-sm font-semibold text-white">➤ {t('d.navigate')}</a>}
          </Card>
        </>
      )}

      {st === 'ASSIGNED' && <><Banner tone="gray">{t('d.receiptLocked')}</Banner><ItemList items={items} state={itemState} readOnly /></>}

      {st === 'AT_SHOP' && (
        <>
          <ItemList items={items} state={itemState}
            onToggle={(it) => setLocal((p) => { const n = { ...p }; if (n[it.id] === 'bought') delete n[it.id]; else n[it.id] = 'bought'; return n; })}
            onUnavailable={(it) => setSheet({ sub: it })} />
          <Row label={t('d.subtotalEst')} value={<Money v={subtotal} />} />
          {!resolved && <p className="text-[13px] text-muted">{t('d.resolveFirst')}</p>}
          <Card className="space-y-3">
            <h2 className="font-bold">{t('d.receiptTitle')}</h2>
            <Field label={t('d.receiptPaid')} hint={est > 0 ? t('d.estimateIs', { n: est, max: allowedReceipt(est, c.rules) }) : t('d.noEstimate', { n: c.rules.receiptNoEstimateAllowance })}>
              <Input type="number" inputMode="numeric" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" />
            </Field>
            {!Number.isNaN(amt) && amt > 0 && <div className="rounded-xl bg-brand-50 p-3 text-sm font-semibold text-brand-800">{t('d.collectPreview', { n: amt + (o.delivery_fee ?? 0) + o.extra_fees, fee: o.delivery_fee ?? 0 })}</div>}
            {needApproval && <Banner tone="amber" title={t('d.needsApproval')}>{t('d.needsApprovalBody', { n: Math.max(0, amt - allowedReceipt(est, c.rules)) })}</Banner>}
            <PhotoPick label={t('d.receiptPhoto')} required={needPhoto} hint={needPhoto ? (amt >= c.rules.receiptPhotoThreshold ? t('d.photoWhyAmount', { n: c.rules.receiptPhotoThreshold }) : t('d.photoWhyEstimate')) : t('d.photoOptional')} file={photo} onChange={setPhoto} />
          </Card>
        </>
      )}

      {st === 'SUBSTITUTION_PENDING' && <SubWait at={evAt('propose_substitution')} payload={lastEvent(events, 'propose_substitution')?.payload} now={now} items={items} />}

      {st === 'SHOP_CLOSED_PENDING' && <Card className="space-y-1 text-center"><div className="text-4xl">🏪</div><div className="font-bold">{t('d.shopClosedWait')}</div><p className="text-sm text-muted">{t('d.shopClosedWaitBody')}</p></Card>}

      {st === 'RECEIPT_APPROVAL' && <ApprovalWait order={o} at={evAt('submit_receipt')} now={now} onChat={() => setSheet('chat')} onSupport={() => setSheet('report')} />}

      {st === 'ON_THE_WAY' && <><CollectCard order={o} /><Banner tone="gray">{t('d.onTheWayHint')}</Banner></>}

      {st === 'AT_DROPOFF' && <DoorWait order={o} at={evAt('courier_at_dropoff')} now={now} calls={calls} onCall={() => setSheet('call')} onChat={() => setSheet('chat')} onNoShow={(w) => run('report_no_show', { waited_min: w, call_attempts: calls })} busy={busy} minWait={c.rules.noShowWaitMin} feeAfter={c.rules.waitFeeAfterMin} />}

      {st === 'NO_SHOW_REVIEW' && <Card className="space-y-1 text-center"><div className="text-4xl">🕵️</div><div className="font-bold">{t('d.noShowWait')}</div><p className="text-sm text-muted">{t('d.noShowWaitBody')}</p></Card>}

      {err && !footer && <Banner tone="red">{err}</Banner>}

      <div className="space-y-2 pt-2">
        <Button variant="secondary" onClick={() => setSheet('more')}>⋯ {t('d.moreActions')}</Button>
        <Sos orderId={id} userId={c.userId} pos={c.pos} />
      </div>

      <Sheet open={sheet === 'more'} onClose={() => setSheet(null)} title={t('d.moreActions')}>
        <div className="space-y-2">
          {['ASSIGNED', 'AT_SHOP'].includes(st) && !receiptExists && <Button variant="secondary" loading={busy} onClick={async () => { if (await run('shop_closed')) setSheet(null); }}>🏪 {t('d.shopClosed')}</Button>}
          <Button variant="secondary" onClick={() => setSheet('cancel')}>🚫 {t('d.cantContinue')}</Button>
          <Button variant="secondary" onClick={() => setSheet('report')}>⚠️ {t('d.reportProblem')}</Button>
        </div>
      </Sheet>
      <CancelSheet open={sheet === 'cancel'} onClose={() => setSheet(null)} order={o} strikes={c.courier.cancel_strikes} busy={busy} canCancel={CANCEL_STATES.includes(st) && !receiptExists}
        onCancel={async (reason) => { if (await run('courier_cancel', { reason })) setSheet(null); }} onSupport={() => setSheet('report')} />
      <ReportSheet open={sheet === 'report'} onClose={() => setSheet(null)} orderId={id} userId={c.userId} />
      <CallSheet open={sheet === 'call'} onClose={() => setSheet(null)} calls={calls} atDoor={st === 'AT_DROPOFF'}
        onLog={async () => { setCalls((n) => n + 1); await supabase.from('messages').insert({ order_id: id, sender_id: c.userId, body: t('d.callMessage') }); }} onChat={() => setSheet('chat')} />
      <ChatSheet open={sheet === 'chat'} onClose={() => setSheet(null)} orderId={id} userId={c.userId} />
      <DeliverSheet open={sheet === 'deliver'} onClose={() => setSheet(null)} order={o} busy={busy} onConfirm={async (tip) => { if (await run('deliver', tip > 0 ? { tip_reported: tip } : {})) setSheet(null); }} />
      <SubSheet item={typeof sheet === 'object' && sheet ? sheet.sub : null} onClose={() => setSheet(null)} timeoutSec={c.rules.substitutionTimeoutSec} busy={busy}
        onSkip={(it) => { setLocal((p) => ({ ...p, [it.id]: 'skipped' })); setSheet(null); }}
        onPropose={async (it, name, delta) => {
          setLocal((p) => ({ ...p, [it.id]: 'proposed' })); // optimistic
          if (await run('propose_substitution', { item_id: it.id, name, price_delta: delta })) setSheet(null);
          else setLocal((p) => { const n = { ...p }; delete n[it.id]; return n; });
        }} />
    </Page>
  );
}

const step = (s: string) => (s === 'ASSIGNED' ? 1 : ['AT_SHOP', 'SUBSTITUTION_PENDING', 'SHOP_CLOSED_PENDING', 'RECEIPT_APPROVAL'].includes(s) ? 2 : s === 'ON_THE_WAY' ? 3 : 4);

// ───────────────────────── items
function ItemList({ items, state, onToggle, onUnavailable, readOnly }: { items: OrderItem[]; state: (i: OrderItem) => string; onToggle?: (i: OrderItem) => void; onUnavailable?: (i: OrderItem) => void; readOnly?: boolean }) {
  const { t } = useI18n();
  return (
    <Card className="space-y-2">
      <div className="flex items-center justify-between"><h2 className="font-bold">{t('d.itemsToBuy')}</h2><span className="text-[13px] font-semibold text-brand-700">{t('d.nItems', { n: items.length })}</span></div>
      {items.length === 0 && <p className="text-sm text-muted">{t('d.noItems')}</p>}
      {items.map((it) => {
        const k = state(it);
        const done = k === 'bought' || k === 'substituted';
        return (
          <div key={it.id} className={`flex items-center gap-3 rounded-xl bg-slate-50 p-3 ${k === 'skipped' ? 'opacity-60' : ''}`}>
            {!readOnly && <button onClick={() => onToggle?.(it)} disabled={k === 'skipped' || k === 'proposed' || k === 'substituted'} aria-label="bought" className={`grid h-11 w-11 shrink-0 place-items-center rounded-full border-2 ${done ? 'border-brand-700 bg-brand-700 text-white' : 'border-slate-300 bg-white'}`}>{done && '✓'}</button>}
            <div className="min-w-0 flex-1">
              <div className={`text-[15px] font-semibold ${k === 'skipped' ? 'line-through' : ''}`}>{it.qty}× {it.name}{it.must_match && <span title={t('d.exactMatch')}> 🔒</span>}</div>
              {it.note && <div className="text-[13px] text-muted">{it.note}</div>}
              {k === 'substituted' && <div className="text-[13px] font-semibold text-brand-700">↻ {it.substitute_name} ({(it.substitute_price_delta ?? 0) >= 0 ? '+' : ''}{it.substitute_price_delta ?? 0})</div>}
              {k === 'proposed' && <div className="text-[13px] font-semibold text-amber-700">⏳ {t('d.awaitingCustomer')}</div>}
              {k === 'skipped' && <div className="text-[13px] text-muted">{it.substitution_response === 'timeout' ? t('d.noAnswerSkipped') : t('d.skipped')}</div>}
            </div>
            {it.est_price != null && <span className="text-[13px] text-muted">{it.est_price}</span>}
            {!readOnly && !['skipped', 'substituted', 'proposed'].includes(k) && <button onClick={() => onUnavailable?.(it)} aria-label="unavailable" className="grid h-11 w-11 place-items-center rounded-full text-xl">⋯</button>}
          </div>
        );
      })}
    </Card>
  );
}

function SubSheet({ item, onClose, onSkip, onPropose, timeoutSec, busy }: { item: OrderItem | null; onClose: () => void; onSkip: (i: OrderItem) => void; onPropose: (i: OrderItem, name: string, delta: number) => void; timeoutSec: number; busy: boolean }) {
  const { t } = useI18n(); const [mode, setMode] = useState<'pick' | 'form'>('pick'); const [name, setName] = useState(''); const [delta, setDelta] = useState('0');
  useEffect(() => { setMode('pick'); setName(''); setDelta('0'); }, [item?.id]);
  return (
    <Sheet open={!!item} onClose={onClose} title={item ? `${item.qty}× ${item.name}` : ''}>
      {item && (mode === 'pick' ? (
        <div className="space-y-2">
          <p className="text-sm text-muted">{t('d.unavailableBody')}</p>
          {item.must_match ? <Banner tone="amber">🔒 {t('d.exactMatchBody')}</Banner> : <Button onClick={() => setMode('form')}>↻ {t('d.proposeReplacement')}</Button>}
          <Button variant="secondary" onClick={() => onSkip(item)}>{t('d.skipItem')}</Button>
        </div>
      ) : (
        <div className="space-y-3">
          <Field label={t('d.replacementName')}><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label={t('d.priceDiff')} hint={t('d.priceDiffHint')}><Input type="number" inputMode="numeric" value={delta} onChange={(e) => setDelta(e.target.value)} /></Field>
          <Banner tone="gray">⏱ {t('d.customerHasMin', { n: Math.round(timeoutSec / 60) })}</Banner>
          <Button loading={busy} disabled={name.trim().length < 2 || Number.isNaN(Number(delta))} onClick={() => onPropose(item, name.trim(), Math.round(Number(delta)))}>{t('d.sendProposal')}</Button>
        </div>
      ))}
    </Sheet>
  );
}

// ───────────────────────── waiting states
function SubWait({ at, payload, now, items }: { at: string; payload?: Record<string, any>; now: number; items: OrderItem[] }) {
  const { t } = useI18n(); const c = useCourier();
  const left = secondsLeft(new Date(new Date(at).getTime() + c.rules.substitutionTimeoutSec * 1000).toISOString(), now);
  const it = items.find((i) => i.id === payload?.item_id);
  return (
    <Card className="space-y-2 text-center">
      <div className="text-4xl">↻</div><div className="font-bold">{t('d.subWait')}</div>
      {it && <div className="text-sm">{it.name} → <b>{payload?.name}</b> ({(payload?.price_delta ?? 0) >= 0 ? '+' : ''}{payload?.price_delta ?? 0} {t('egp')})</div>}
      <div className="text-3xl font-extrabold tabular-nums">{mmss(left)}</div>
      <p className="text-sm text-muted">{left > 0 ? t('d.subWaitBody') : t('d.subTimeout')}</p>
    </Card>
  );
}

function ApprovalWait({ order, at, now, onChat, onSupport }: { order: Order; at: string; now: number; onChat: () => void; onSupport: () => void }) {
  const { t } = useI18n();
  const left = secondsLeft(new Date(new Date(at).getTime() + 180_000).toISOString(), now);
  return (
    <Card tone="amber" className="space-y-3 text-center">
      <div className="text-4xl">🧾</div><div className="font-bold">{t('d.approvalWait')}</div>
      <div className="text-[15px]">{t('d.receiptAmountIs')} <Money v={order.receipt_amount} className="font-bold" /> · {t('d.estimateShort')} <Money v={order.estimated_receipt} /></div>
      <div className="text-3xl font-extrabold tabular-nums">{mmss(left)}</div>
      <p className="text-sm">{t('d.approvalWaitBody')}</p>
      <Button variant="secondary" onClick={onChat}>💬 {t('message')}</Button>
      {left === 0 && <div className="space-y-2 border-t border-amber-200 pt-3"><p className="text-sm">{t('d.approvalLate')}</p><Button variant="amber" onClick={onSupport}>{t('d.askSupport')}</Button></div>}
    </Card>
  );
}

function CollectCard({ order }: { order: Order }) {
  const { t } = useI18n();
  return (
    <Card tone="brand" className="space-y-1">
      <div className="flex items-center justify-between"><span className="font-bold">{t('d.collectFromCustomer')}</span><Money v={cashToCollect(order)} className="text-2xl font-extrabold text-brand-800" /></div>
      <Row label={t('d.receiptTotal')} value={<Money v={order.receipt_amount ?? order.estimated_receipt} />} />
      <Row label={t('d.deliveryFee')} value={<Money v={order.delivery_fee} />} />
      {order.extra_fees > 0 && <Row label={t('d.extraFees')} value={<Money v={order.extra_fees} />} />}
      <p className="pt-1 text-[13px] text-muted">{t('d.keepCashNote')}</p>
    </Card>
  );
}

function DoorWait({ order, at, now, calls, onCall, onChat, onNoShow, busy, minWait, feeAfter }: { order: Order; at: string; now: number; calls: number; onCall: () => void; onChat: () => void; onNoShow: (waited: number) => void; busy: boolean; minWait: number; feeAfter: number }) {
  const { t } = useI18n();
  const waitedSec = Math.max(0, Math.floor((now - new Date(at).getTime()) / 1000)); const waitedMin = Math.floor(waitedSec / 60);
  const canReport = waitedMin >= minWait && calls >= 2;
  return (
    <>
      <CollectCard order={order} />
      <Card className="space-y-3">
        <div className="flex items-center justify-between"><span className="font-bold">⏱ {t('d.waiting')}</span><span className="text-2xl font-extrabold tabular-nums">{mmss(waitedSec)}</span></div>
        {waitedMin >= feeAfter && <Banner tone="amber">{t('d.waitFee')}</Banner>}
        <div className="flex gap-2"><Button variant="secondary" onClick={onCall}>📞 {t('d.callAttempts', { n: Math.min(calls, 2) })}</Button><Button variant="secondary" onClick={onChat}>💬 {t('message')}</Button></div>
        <Button variant="danger" disabled={!canReport} loading={busy} onClick={() => onNoShow(waitedMin)}>{t('d.reportNoShow')}</Button>
        {!canReport && <p className="text-[13px] text-muted">{t('d.noShowRule', { m: minWait })}</p>}
      </Card>
    </>
  );
}

// ───────────────────────── sheets
function CancelSheet({ open, onClose, order, strikes, busy, canCancel, onCancel, onSupport }: { open: boolean; onClose: () => void; order: Order; strikes: number; busy: boolean; canCancel: boolean; onCancel: (reason: string) => void; onSupport: () => void }) {
  const { t } = useI18n(); const [reason, setReason] = useState<string>(''); const [text, setText] = useState('');
  const final = reason === 'other' ? text.trim() : reason ? t(`d.cr_${reason}`) : '';
  return (
    <Sheet open={open} onClose={onClose} title={t('d.cantContinue')}>
      {!canCancel ? (
        <div className="space-y-3"><Banner tone="amber" title={t('d.alreadyBought')}>{t('d.alreadyBoughtBody')}</Banner><Button onClick={onSupport}>{t('d.contactSupport')}</Button></div>
      ) : (
        <div className="space-y-2">
          {CANCEL_REASONS.map((r) => <button key={r} onClick={() => setReason(r)} className={`flex min-h-12 w-full items-center rounded-2xl border px-4 text-start text-[15px] font-semibold ${reason === r ? 'border-brand-500 bg-brand-50' : 'border-line'}`}>{t(`d.cr_${r}`)}</button>)}
          {reason === 'other' && <Textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('d.cr_other')} />}
          <Banner tone="amber">{t('d.strikeNote', { n: strikes, max: 3 })}{order.status === 'SHOP_CLOSED_PENDING' && <span className="block pt-1">{t('d.shopClosedNoStrike')}</span>}</Banner>
          <Button variant="danger" loading={busy} disabled={final.length < 2} onClick={() => onCancel(final)}>{t('d.confirmCancel')}</Button>
        </div>
      )}
    </Sheet>
  );
}

function ReportSheet({ open, onClose, orderId, userId }: { open: boolean; onClose: () => void; orderId: string; userId: string }) {
  const { t } = useI18n(); const [text, setText] = useState(''); const [busy, setBusy] = useState(false); const [done, setDone] = useState<boolean | null>(null);
  const send = async () => {
    setBusy(true);
    const { error } = await supabase.from('issues').insert({ order_id: orderId, reporter_id: userId, type: 'delivery_or_courier', details: text.trim() || 'courier support request' });
    setBusy(false); setDone(!error);
  };
  useEffect(() => { if (open) { setDone(null); setText(''); } }, [open]);
  return (
    <Sheet open={open} onClose={onClose} title={t('d.reportProblem')}>
      {done ? <div className="space-y-3"><Banner tone="green">{t('d.reportSent')}</Banner><Button onClick={onClose}>{t('close')}</Button></div> : (
        <div className="space-y-3"><Textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('d.reportPlaceholder')} />{done === false && <Banner tone="red">{t('d.sendFailed')}</Banner>}<Button loading={busy} onClick={send}>{t('submit')}</Button></div>
      )}
    </Sheet>
  );
}

function CallSheet({ open, onClose, calls, atDoor, onLog, onChat }: { open: boolean; onClose: () => void; calls: number; atDoor: boolean; onLog: () => Promise<void>; onChat: () => void }) {
  const { t } = useI18n(); const [busy, setBusy] = useState(false);
  return (
    <Sheet open={open} onClose={onClose} title={`📞 ${t('d.callThrough')}`}>
      <div className="space-y-3">
        <p className="text-sm text-muted">{t('d.callNotice')}</p>
        {atDoor && <Banner tone="gray">{t('d.callCount', { n: Math.min(calls, 2) })}</Banner>}
        <Button loading={busy} onClick={async () => { setBusy(true); try { await onLog(); } finally { setBusy(false); } }}>{t('d.requestCall')}</Button>
        <Button variant="secondary" onClick={() => { onClose(); setTimeout(onChat, 50); }}>💬 {t('d.openChat')}</Button>
      </div>
    </Sheet>
  );
}

function DeliverSheet({ open, onClose, order, busy, onConfirm }: { open: boolean; onClose: () => void; order: Order; busy: boolean; onConfirm: (tip: number) => void }) {
  const { t } = useI18n(); const due = cashToCollect(order);
  const [paid, setPaid] = useState(''); const [tip, setTip] = useState('');
  useEffect(() => { if (open) { setPaid(''); setTip(''); } }, [open]);
  const p = paid === '' ? due : Math.round(Number(paid)); const change = p - due; const short = p < due;
  const quick = [50, 100, 200].map((n) => Math.ceil(due / n) * n).filter((v, i, a) => v > due && a.indexOf(v) === i).slice(0, 2);
  return (
    <Sheet open={open} onClose={onClose} title={t('d.collectAndDeliver')}>
      <div className="space-y-3">
        <div className="rounded-2xl bg-brand-50 p-4 text-center"><div className="text-sm text-muted">{t('d.collectFromCustomer')}</div><Money v={due} className="text-4xl font-extrabold text-brand-800" /></div>
        <div className="flex gap-2">
          <button onClick={() => setPaid('')} className={`min-h-11 flex-1 rounded-xl border text-sm font-semibold ${paid === '' ? 'border-brand-500 bg-brand-50' : 'border-line'}`}>{t('d.exactAmount')}</button>
          {quick.map((v) => <button key={v} onClick={() => setPaid(String(v))} className={`min-h-11 flex-1 rounded-xl border text-sm font-semibold ${paid === String(v) ? 'border-brand-500 bg-brand-50' : 'border-line'}`}>{v}</button>)}
        </div>
        <Field label={t('d.paidWith')}><Input type="number" inputMode="numeric" value={paid} onChange={(e) => setPaid(e.target.value)} placeholder={String(due)} /></Field>
        {short ? <Banner tone="red">{t('d.shortCash', { n: due - p })}</Banner> : <Row label={t('d.changeToGive')} value={<Money v={change} />} strong tone="green" />}
        <Field label={t('d.tipReceived')} hint={t('d.tipHint')}><Input type="number" inputMode="numeric" min={0} value={tip} onChange={(e) => setTip(e.target.value)} placeholder="0" /></Field>
        <Button loading={busy} disabled={short} onClick={() => onConfirm(Math.max(0, Math.round(Number(tip) || 0)))}>✓ {t('d.confirmDelivered')}</Button>
      </div>
    </Sheet>
  );
}

// ───────────────────────── end screens
function Delivered({ order }: { order: Order }) {
  const { t } = useI18n(); const c = useCourier();
  const [today, setToday] = useState<number | null>(null); const [stars, setStars] = useState(0); const [rated, setRated] = useState(false);
  useEffect(() => {
    supabase.from('orders').select('courier_payout').eq('courier_id', c.userId).eq('status', 'DELIVERED').gte('delivered_at', startOfDay().toISOString())
      .then(({ data }) => setToday((data ?? []).reduce((s, r: any) => s + (r.courier_payout ?? 0), 0)));
  }, [c.userId, order.id]);
  const rate = async (n: number) => { setStars(n); const { error } = await supabase.from('ratings').insert({ order_id: order.id, from_id: c.userId, to_id: order.customer_id, stars: n }); if (!error) setRated(true); };
  return (
    <Page title={`#${order.code}`} footer={<Link href="/d"><Button>{t('d.nextOrder')}</Button></Link>}>
      <div className="grid place-items-center gap-2 py-6 text-center"><div className="grid h-20 w-20 place-items-center rounded-full bg-brand-100 text-4xl">✓</div><h2 className="text-xl font-bold">{t('d.deliveredTitle')}</h2></div>
      <Card tone="brand" className="space-y-1 text-center"><div className="text-sm text-muted">{t('d.youEarned')}</div><Money v={order.courier_payout} className="text-4xl font-extrabold text-brand-800" /></Card>
      <Card><Row label={t('d.todayNet')} value={<Money v={today} />} /><Row label={t('d.cashCollectedInfo')} value={<Money v={cashToCollect(order) + (order.tip ?? 0)} />} /><Row label={t('d.owedToHatly')} value={<Money v={c.owed} />} /></Card>
      <Card className="space-y-2 text-center"><div className="text-sm font-semibold">{rated ? t('d.thanksRating') : t('d.rateCustomer')}</div>
        <div className="flex justify-center gap-1">{[1, 2, 3, 4, 5].map((n) => <button key={n} disabled={rated} onClick={() => rate(n)} aria-label={`${n}`} className={`grid h-11 w-11 place-items-center text-3xl ${n <= stars ? 'text-amber-brand' : 'text-slate-300'}`}>★</button>)}</div></Card>
      <Link href={`/d/trip/${order.id}`} className="block text-center text-sm font-semibold text-brand-700 underline">{t('d.tripDetails')}</Link>
    </Page>
  );
}

function Closed({ order }: { order: Order }) {
  const { t } = useI18n();
  return (
    <Page title={`#${order.code}`} footer={<Link href="/d"><Button>{t('d.backToRadar')}</Button></Link>}>
      <div className="grid place-items-center gap-2 py-8 text-center"><div className="text-5xl">{order.status === 'FAILED' ? '⚠️' : '🚫'}</div><h2 className="text-xl font-bold">{order.status === 'FAILED' ? t('d.orderFailed') : order.cancel_by === 'admin' ? t('d.adminCanceled') : t('d.customerCanceled')}</h2>
        {order.cancel_fee > 0 && <Banner tone="green">{t('d.compensation', { n: order.cancel_fee })}</Banner>}</div>
    </Page>
  );
}
