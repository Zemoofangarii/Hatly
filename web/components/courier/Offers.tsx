'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, errText, orderEvent } from '@/lib/api';
import { secondsLeft, useNow } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import { TIER } from '@/lib/status';
import { Banner, Button, CountdownRing, Pill, Sheet, VehiclePill } from '@/components/ui';
import { OfferRow, useCourier } from './ctx';
import { payoutFor, basePayout } from './util';

const REASONS = ['tooFar', 'vehicleIssue', 'break'] as const;

export function useOfferActions() {
  const { t, locale } = useI18n(); const router = useRouter(); const c = useCourier();
  const [busy, setBusy] = useState<string | null>(null); const [err, setErr] = useState<string | null>(null);
  const accept = async (o: OfferRow) => {
    setBusy(o.id); setErr(null);
    try { await orderEvent(o.order_id, 'courier_accept'); await c.reload(); router.push(`/d/order/${o.order_id}`); return true; }
    catch (e: any) { setErr(e?.code === 'INVALID_STATE' || e?.code === 'ACTOR_NOT_ALLOWED' ? t('d.offerTaken') : errText(e, locale)); c.reloadOffers(); }
    finally { setBusy(null); }
  };
  const decline = async (o: OfferRow, reason: string) => {
    setBusy(o.id); setErr(null);
    try { await api.declineOffer(o.order_id, reason); } catch (e: any) { setErr(errText(e, locale)); }
    finally { setBusy(null); c.reloadOffers(); }
  };
  return { accept, decline, busy, err, clearErr: () => setErr(null) };
}

export function DeclineSheet({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (reason: string) => void }) {
  const { t } = useI18n();
  return (
    <Sheet open={open} onClose={onClose} title={t('d.declineTitle')}>
      <div className="space-y-2">{REASONS.map((r) => <Button key={r} variant="secondary" onClick={() => onPick(r)}>{t(`d.decline_${r}`)}</Button>)}</div>
    </Sheet>
  );
}

/** Request card for the radar list (compact) and the takeover overlay (big). */
export function OfferCard({ offer, big, disabled, busy, onAccept, onDecline }: { offer: OfferRow; big?: boolean; disabled?: boolean; busy?: boolean; onAccept: () => void; onDecline: () => void }) {
  const { t, locale } = useI18n(); const { rules } = useCourier(); const now = useNow();
  const left = secondsLeft(offer.expires_at, now); const o = offer.order;
  const payout = payoutFor(offer.quoted_fee, offer.bonus, rules);
  const tier = o ? TIER[o.tier] : null;
  return (
    <div className={`rounded-2xl border bg-white p-4 ${offer.is_pool ? 'border-line' : 'border-brand-500'} ${big ? 'space-y-4 shadow-lg' : 'space-y-3'}`}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">{!offer.is_pool && <Pill tone="green">{t('d.forYou')}</Pill>}{o && <span className="text-[13px] text-muted" dir="ltr">#{o.code}</span>}</div>
          <div className={`mt-1 truncate font-bold ${big ? 'text-2xl' : 'text-lg'}`}>{o?.pickup_label ?? '—'}</div>
          <div className="truncate text-sm text-muted">→ {o?.dropoff_label ?? '—'}</div>
        </div>
        <div className="text-end">
          <div className={`font-extrabold text-brand-800 ${big ? 'text-4xl' : 'text-2xl'}`}>{payout} <span className="text-sm">{t('egp')}</span></div>
          <div className="text-[13px] text-muted">{t('d.yourPayout')}</div>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {o && <Pill>↕ {o.distance_km} {t('km')}</Pill>}
        {o && tier && <Pill>⚖ {locale === 'ar' ? tier.ar : tier.en}{o.weight_kg ? ` · ~${o.weight_kg} kg` : ''}</Pill>}
        <VehiclePill v={offer.vehicle} />
        {offer.eta_min != null && <Pill tone="blue">⏱ {t('d.etaShop', { n: offer.eta_min })}</Pill>}
        {offer.bonus > 0 && <Pill tone="amber">+{offer.bonus} {t('egp')} {t('d.farBonus')}</Pill>}
      </div>
      {big && offer.bonus > 0 && <div className="text-[13px] text-muted">{t('d.payoutSplit', { base: basePayout(offer.quoted_fee, rules), bonus: offer.bonus })}</div>}
      <div className="flex items-center gap-3">
        {big && <CountdownRing seconds={left} total={rules.offerTimeoutSec} size={72} />}
        <Button disabled={disabled || left === 0} loading={busy} onClick={onAccept}>{t('d.accept')}{!big && ` · ${left}s`}</Button>
        <Button variant="secondary" className="!w-28" disabled={busy} onClick={onDecline}>{big ? t('d.decline') : t('d.skip')}</Button>
      </div>
    </div>
  );
}

/** D5: full-screen takeover for offers addressed to this courier while the app is open. */
export function OfferOverlay() {
  const { t } = useI18n(); const { incoming, activeOrder } = useCourier(); const act = useOfferActions();
  const [cur, setCur] = useState<OfferRow | null>(null);
  const dismissed = useRef(new Set<string>());
  const [declining, setDeclining] = useState(false);
  const direct = incoming.find((o) => !o.is_pool && !dismissed.current.has(o.id));
  useEffect(() => { if (direct && (!cur || cur.id !== direct.id) && !incoming.some((o) => o.id === cur?.id)) setCur(direct); }, [direct, cur, incoming]);
  if (!cur || activeOrder) return null;
  const live = incoming.find((o) => o.id === cur.id);
  const close = () => { dismissed.current.add(cur.id); setCur(null); setDeclining(false); };
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-brand-800/95 p-4">
      <div className="w-full max-w-[430px] space-y-3">
        <div className="text-center text-lg font-bold text-white">🔔 {t('d.newRequest')}</div>
        {live ? (
          <>
            <OfferCard big offer={live} busy={act.busy === live.id} onAccept={() => act.accept(live).then((ok) => ok && close())} onDecline={() => setDeclining(true)} />
            {act.err && <Banner tone="red">{act.err}</Banner>}
            <button onClick={close} className="min-h-11 w-full text-sm font-semibold text-white/80 underline">{t('d.notNowOffer')}</button>
            <DeclineSheet open={declining} onClose={() => setDeclining(false)} onPick={async (r) => { setDeclining(false); await act.decline(live, r); close(); }} />
          </>
        ) : (
          <div className="space-y-3 rounded-2xl bg-white p-6 text-center"><div className="text-4xl">⌛</div><div className="font-bold">{t('d.offerExpired')}</div><p className="text-sm text-muted">{t('d.offerExpiredBody')}</p>{act.err && <Banner tone="red">{act.err}</Banner>}<Button onClick={close}>{t('close')}</Button></div>
        )}
      </div>
    </div>
  );
}
