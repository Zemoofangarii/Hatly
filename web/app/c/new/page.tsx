'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useProfile } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import { api, ApiError, errText } from '@/lib/api';
import { TIER, VEHICLE } from '@/lib/status';
import type { Quote, Tier } from '@/lib/types';
import { Banner, Button, Card, Field, Input, Money, Page, Pill, Row, Spinner } from '@/components/ui';
import MapLazy from '@/components/MapLazy';
import ShopSearch from '@/components/customer/ShopSearch';
import { LatLng, OfflineBanner, REORDER_KEY, ReorderDraft, Toggle, cx, pickCurrent, useAddresses } from '@/components/customer/kit';

type Row_ = { id: number; name: string; qty: number; note: string; must_match: boolean; est: string; open: boolean };
let uid_ = 1;
const blank = (): Row_ => ({ id: uid_++, name: '', qty: 1, note: '', must_match: false, est: '', open: false });
const TIERS: Tier[] = ['light', 'medium', 'heavy', 'xheavy'];
const MAX_RECEIPT = 1500;

export default function NewOrder() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const { profile, session } = useProfile('customer');
  const { list: addrs, loading: addrLoading } = useAddresses(session?.user.id);
  const addr = pickCurrent(addrs);

  const [shop, setShop] = useState('');
  const [pickup, setPickup] = useState<LatLng | null>(null);
  const [rows, setRows] = useState<Row_[]>([blank()]);
  const [allowSub, setAllowSub] = useState(true);
  const [note, setNote] = useState(''); const noteTouched = useRef(false);
  const [tier, setTier] = useState<Tier>('medium');
  const [kg, setKg] = useState('8');
  const [quote, setQuote] = useState<Quote | null>(null);
  const [qBusy, setQBusy] = useState(false);
  const [qErr, setQErr] = useState<ApiError | { code: string } | null>(null);
  const [saving, setSaving] = useState(false); const [err, setErr] = useState<string | null>(null);

  // prefill from reorder / quick-start shop
  useEffect(() => {
    const q = new URLSearchParams(location.search).get('shop');
    if (q) setShop(q);
    try {
      const raw = sessionStorage.getItem(REORDER_KEY);
      if (raw) {
        sessionStorage.removeItem(REORDER_KEY);
        const d = JSON.parse(raw) as ReorderDraft;
        if (d.shop) setShop(d.shop);
        if (d.items?.length) setRows(d.items.map((i) => ({ ...blank(), name: i.name, qty: i.qty || 1, note: i.note ?? '', must_match: !!i.must_match, est: i.est_price ? String(i.est_price) : '', open: !!(i.note || i.must_match) })));
      }
    } catch { /* ignore */ }
  }, []);
  useEffect(() => { if (addr && !noteTouched.current) setNote(addr.delivery_note ?? ''); }, [addr?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const needKg = tier === 'heavy' || tier === 'xheavy';
  const range = tier === 'heavy' ? [5, 15] : [15, 30];
  const kgNum = needKg ? Number(kg) : undefined;
  const estimated = useMemo(() => rows.reduce((s, r) => s + (Number(r.est) || 0) * r.qty, 0), [rows]);
  const filled = rows.filter((r) => r.name.trim());
  const overReceipt = estimated > MAX_RECEIPT;
  const tooHeavyLocal = needKg && (kgNum ?? 0) > 30;
  const kgOk = !needKg || ((kgNum ?? 0) > 0);

  const pickTier = (x: Tier) => { setTier(x); setKg(x === 'heavy' ? '8' : x === 'xheavy' ? '20' : ''); };

  // live estimate, debounced
  useEffect(() => {
    setQuote(null);
    if (!pickup || !addr?.pt || !kgOk) { setQErr(null); return; }
    if (tooHeavyLocal) { setQErr({ code: 'NOT_SERVICEABLE_WEIGHT' }); return; }
    if (overReceipt) { setQErr({ code: 'RECEIPT_ESTIMATE_TOO_HIGH' }); return; }
    let dead = false; setQBusy(true); setQErr(null);
    const h = setTimeout(async () => {
      try {
        const q = await api.quote({ pickup, dropoff: addr.pt, tier, kg: needKg ? kgNum : undefined, estimatedReceipt: estimated });
        if (!dead) setQuote(q);
      } catch (e: any) { if (!dead) setQErr(e instanceof ApiError ? e : { code: e?.code ?? 'ERROR' }); }
      if (!dead) setQBusy(false);
    }, 400);
    return () => { dead = true; clearTimeout(h); setQBusy(false); };
  }, [pickup, addr?.pt?.lat, addr?.pt?.lng, tier, kgNum, estimated, kgOk, tooHeavyLocal, overReceipt]); // eslint-disable-line react-hooks/exhaustive-deps

  const rec = quote?.options.find((o) => o.vehicle === quote.recommended) ?? quote?.options[0];
  const setRow = (id: number, p: Partial<Row_>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r)));
  const canSubmit = !!rec && !!addr?.pt && !!pickup && filled.length > 0 && !qBusy && !qErr && !saving;

  const submit = async () => {
    if (!canSubmit || !addr?.pt || !pickup) return;
    setSaving(true); setErr(null);
    try {
      const r = await api.createOrder({
        pickup: { ...pickup, label: shop.trim() || t('c.pinnedShop') },
        dropoff: { ...addr.pt, label: addr.label, address_id: addr.id },
        delivery_note: note.trim() || null, tier, kg: needKg ? kgNum : undefined,
        items: filled.map((i) => ({ name: i.name.trim(), qty: i.qty, note: i.note.trim() || null, must_match: i.must_match, est_price: i.est ? Number(i.est) : null })),
        allow_substitutions: allowSub, estimated_receipt: estimated,
      });
      router.replace(`/c/order/${r.order_id}`);
    } catch (e) { setErr(errText(e, locale)); setSaving(false); }
  };

  if (!profile || addrLoading) return <Page title={t('c.createOrder')} back="/c"><Spinner label={t('loading')} /></Page>;
  if (!addr?.pt) {
    return (
      <Page title={t('c.createOrder')} back="/c">
        <Card tone="amber"><div className="font-bold">{t('c.noAddressTitle')}</div><p className="mb-3 text-sm">{t('c.needAddressToOrder')}</p>
          <Link href="/c/addresses/new" className="grid min-h-11 place-items-center rounded-2xl bg-brand-800 text-sm font-semibold text-white">{t('c.addAddress')}</Link></Card>
      </Page>
    );
  }

  const code = qErr?.code;
  const heavyErr = code === 'NOT_SERVICEABLE_WEIGHT' || code === 'NOT_SERVICEABLE_VEHICLE';
  const L = quote ? rec!.lines : null;

  return (
    <Page
      title={t('c.createOrder')} back="/c"
      right={quote ? <Pill tone="green">{quote.distanceKm} {t('km')}</Pill> : undefined}
      footer={<>{err && <div className="text-center text-xs font-medium text-danger">{err}</div>}
        <Button loading={saving} disabled={!canSubmit} onClick={submit}>{t('c.findCouriers')}</Button></>}
    >
      <OfflineBanner />
      <Card className="overflow-hidden !p-0">
        <MapLazy height={190} center={pickup ?? addr.pt} onPick={setPickup}
          points={[{ ...addr.pt, kind: 'home' }, ...(pickup ? [{ ...pickup, kind: 'shop' as const }] : [])]} route={pickup ? [[pickup.lat, pickup.lng], [addr.pt.lat, addr.pt.lng]] : undefined} />
        <div className="px-4 py-3 text-[13px] font-semibold text-muted">{pickup ? `✓ ${shop || t('c.pinnedShop')} → ${addr.label}` : `👆 ${t('c.tapToPinShop')}`}</div>
      </Card>

      <Card>
        <Field label={t('c.shopName')} hint={t('c.searchShopHint')}><ShopSearch value={shop} onChange={setShop} onPick={(p) => setPickup(p)} near={pickup ?? addr.pt} /></Field>
        <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-sm">
          <span className="text-muted">{t('c.dropoff')}</span>
          <Link href="/c/addresses" className="font-bold text-brand-800">{addr.label} · {t('c.change')}</Link>
        </div>
      </Card>

      <Card>
        <h2 className="mb-2 text-[17px] font-bold">{t('c.whatBuy')}</h2>
        <div className="space-y-3">
          {rows.map((r, n) => (
            <div key={r.id} className="rounded-2xl border border-line bg-slate-50 p-3">
              <div className="flex items-center gap-2">
                <Input value={r.name} onChange={(e) => setRow(r.id, { name: e.target.value })} placeholder={`${t('c.itemName')} ${n + 1}`} className="!bg-white" />
                {rows.length > 1 && <button aria-label={t('c.remove')} onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-lg text-danger">✕</button>}
              </div>
              <div className="mt-2 flex items-center gap-2">
                <div className="flex items-center rounded-2xl border border-line bg-white" dir="ltr">
                  <button aria-label="-" className="h-11 w-11 text-lg font-bold" onClick={() => setRow(r.id, { qty: Math.max(1, r.qty - 1) })}>−</button>
                  <span className="w-8 text-center font-bold">{r.qty}</span>
                  <button aria-label="+" className="h-11 w-11 text-lg font-bold" onClick={() => setRow(r.id, { qty: Math.min(99, r.qty + 1) })}>+</button>
                </div>
                <Input inputMode="numeric" value={r.est} onChange={(e) => setRow(r.id, { est: e.target.value.replace(/\D/g, '').slice(0, 5) })} placeholder={t('c.estPrice')} className="!bg-white" />
                <button onClick={() => setRow(r.id, { open: !r.open })} className="min-h-11 shrink-0 px-2 text-[13px] font-bold text-brand-800">{r.open ? '▴' : '▾'} {t('c.details')}</button>
              </div>
              {(r.open || r.note || r.must_match) && (
                <div className="mt-2 space-y-1">
                  <Input value={r.note} onChange={(e) => setRow(r.id, { note: e.target.value })} placeholder={t('c.itemNote')} className="!bg-white" />
                  <Toggle on={r.must_match} onChange={(v) => setRow(r.id, { must_match: v })} label={t('c.exactOnly')} hint={t('c.exactOnlyHint')} />
                </div>
              )}
            </div>
          ))}
        </div>
        <Button variant="secondary" className="mt-3" onClick={() => setRows((rs) => [...rs, blank()])} disabled={rows.length >= 40}>+ {t('c.addItem')}</Button>
        <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-sm"><span className="text-muted">{t('c.estReceipt')}</span><Money v={estimated} className="font-bold" /></div>
        <p className="mt-2 text-[13px] text-muted">🚫 {t('c.restrictedNote')}</p>
        <div className="mt-2 border-t border-line pt-2">
          <Toggle on={allowSub} onChange={setAllowSub} label={t('c.allowSubs')} hint={t('c.allowSubsHint')} />
        </div>
      </Card>

      <Card>
        <Field label={t('c.deliveryNote')}><Input value={note} onChange={(e) => { noteTouched.current = true; setNote(e.target.value); }} placeholder={t('c.deliveryNotePh')} /></Field>
      </Card>

      <Card>
        <h2 className="mb-2 text-[17px] font-bold">{t('c.weight')}</h2>
        <div className="grid grid-cols-2 gap-2">
          {TIERS.map((x) => (
            <button key={x} onClick={() => pickTier(x)} className={cx('min-h-14 rounded-2xl border p-3 text-start', tier === x ? 'border-brand-500 bg-brand-50' : 'border-line bg-slate-50')}>
              <div className="text-sm font-bold">{tier === x && '✓ '}{TIER[x][locale]}</div>
              <div className="text-[13px] text-muted">{TIER[x].range[locale]}</div>
            </button>
          ))}
        </div>
        {needKg && (
          <div className="mt-3 space-y-2">
            <div className="flex items-center justify-between text-sm"><span className="font-semibold">{t('c.exactWeight')}</span>
              <span className="flex items-center gap-1"><Input inputMode="decimal" value={kg} onChange={(e) => setKg(e.target.value.replace(/[^\d.]/g, '').slice(0, 5))} className="!min-h-11 !w-20 !px-2 text-center" dir="ltr" /> {t('c.kg')}</span></div>
            <input type="range" min={range[0]} max={range[1]} step={0.5} value={Math.min(range[1], Math.max(range[0], kgNum || range[0]))} onChange={(e) => setKg(e.target.value)} className="h-11 w-full accent-brand-800" dir="ltr" aria-label={t('c.exactWeight')} />
            <p className="text-[13px] text-muted">{t('c.kgRequired', { a: range[0], b: range[1] })}</p>
          </div>
        )}
        {quote && <div className="mt-3 flex justify-between text-sm"><span className="text-muted">{t('c.recVehicle')}</span><b>{VEHICLE[quote.recommended].icon} {VEHICLE[quote.recommended][locale]}</b></div>}
      </Card>

      {/* live estimate */}
      {!pickup && <Banner tone="gray">{t('c.pinToEstimate')}</Banner>}
      {pickup && qBusy && <Spinner label={t('c.estimating')} />}
      {heavyErr && (
        <Card tone="danger">
          <div className="text-[17px] font-bold">⚠️ {t('c.tooHeavyTitle')}</div>
          <p className="mb-3 text-sm">{t('c.tooHeavyBody')}</p>
          <div className="space-y-2">
            <Button variant="secondary" onClick={() => { pickTier('medium'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>{t('c.editOrder')}</Button>
            <Banner tone="gray" title={t('c.splitTitle')}>{t('c.splitBody')}</Banner>
          </div>
        </Card>
      )}
      {qErr && !heavyErr && (
        <Banner tone="red" title={code === 'NOT_SERVICEABLE_DISTANCE' ? t('c.tooFarTitle') : code === 'OUTSIDE_SERVICE_AREA' ? t('c.outsideTitle') : code === 'RECEIPT_ESTIMATE_TOO_HIGH' ? t('c.receiptHighTitle') : undefined}>
          {errText(qErr, locale)}
        </Banner>
      )}
      {quote && rec && L && (
        <Card>
          <h2 className="mb-1 text-[17px] font-bold">{t('c.estCost')}</h2>
          <Row label={t('c.base')} value={<Money v={L.base} />} />
          <Row label={`${t('c.distance')} · ${quote.distanceKm} ${t('km')}`} value={<Money v={L.distance} />} />
          <Row label={`${TIER[tier][locale]} ${t('c.weightFee')}`} value={<Money v={L.weight} />} />
          <Row label={`${VEHICLE[rec.vehicle][locale]} ${t('c.tier')}`} value={<Money v={L.vehicle} />} />
          <div className="my-1 border-t border-line" />
          <Row strong tone="green" label={t('c.feeRounded')} value={<Money v={rec.total} />} />
          <Row label={t('c.estReceipt')} value={<Money v={estimated} />} />
          <Row strong tone="green" label={t('c.cashDue')} value={<Money v={rec.cashDue} />} />
          {quote.options.length > 1 && (
            <div className="mt-2 border-t border-line pt-2 text-[13px] text-muted">
              {quote.options.filter((o) => o !== rec).map((o) => <div key={o.vehicle} className="flex justify-between"><span>{VEHICLE[o.vehicle].icon} {VEHICLE[o.vehicle][locale]}</span><Money v={o.total} /></div>)}
            </div>
          )}
          <p className="mt-2 text-[13px] text-muted">{t('c.feeNote')}</p>
        </Card>
      )}
    </Page>
  );
}
