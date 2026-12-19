'use client';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useOffers, useProfile } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import type { Offer, Order, Profile, Vehicle } from '@/lib/types';
import { Spinner } from '@/components/ui';
import { beep, COURIER_ACTIVE, DEFAULT_RULES, Rules, vibrate } from './util';
import Gate from './Gate';
import { OfferOverlay } from './Offers';

export interface CourierRow {
  id: string; vehicle: Vehicle; verification: 'draft' | 'pending_id' | 'active' | 'rejected' | 'suspended';
  rejection_reason: string | null; suspension_reason: string | null; national_id_path: string | null; selfie_path: string | null; license_path: string | null;
  rating_avg: number | null; rating_count: number; online: boolean; trips_total: number; cancel_strikes: number;
}
export type Gps = 'idle' | 'waiting' | 'ok' | 'denied' | 'unavailable';
export type OfferRow = Offer & { order?: Order };
export interface CourierCtx {
  userId: string; profile: Profile; courier: CourierRow; rules: Rules; owed: number; codToday: number; blocked: boolean;
  activeOrder: Order | null; gps: Gps; pos: { lat: number; lng: number } | null;
  incoming: OfferRow[]; reloadOffers: () => void;
  setOnline: (on: boolean) => Promise<void>; reload: () => Promise<void>; refreshProfile: () => Promise<void>;
}
const Ctx = createContext<CourierCtx>(null as any);
export const useCourier = () => useContext(Ctx);

export function CourierProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const { profile, session, refresh } = useProfile('courier');
  const uid = session?.user.id;
  const [courier, setCourier] = useState<CourierRow | null>(null);
  const [ready, setReady] = useState(false);
  const [bal, setBal] = useState({ owed: 0, cod: 0 });
  const [rules, setRules] = useState<Rules>(DEFAULT_RULES);
  const [active, setActive] = useState<Order | null>(null);
  const [gps, setGps] = useState<Gps>('idle');
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null);
  const posRef = useRef<{ lat: number; lng: number; heading: number | null } | null>(null);

  const load = useCallback(async () => {
    if (!uid) return;
    const [c, b, a] = await Promise.all([
      supabase.from('couriers').select('*').eq('id', uid).maybeSingle(),
      supabase.from('courier_balances').select('owed,cod_today').eq('courier_id', uid).maybeSingle(),
      supabase.from('orders').select('*').eq('courier_id', uid).in('status', COURIER_ACTIVE).order('updated_at', { ascending: false }).limit(1).maybeSingle(),
    ]);
    setCourier((c.data as CourierRow | null) ?? null);
    setBal({ owed: b.data?.owed ?? 0, cod: b.data?.cod_today ?? 0 });
    setActive((a.data as Order | null) ?? null);
    setReady(true);
  }, [uid]);

  useEffect(() => {
    if (!uid) return;
    load();
    supabase.from('pricing_rule_sets').select('rules').eq('status', 'active').is('zone_id', null).maybeSingle().then(({ data }) => { if (data?.rules) setRules({ ...DEFAULT_RULES, ...(data.rules as any) }); });
    const ch = supabase.channel(`courier:${uid}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: `courier_id=eq.${uid}` }, () => load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'couriers', filter: `id=eq.${uid}` }, () => load())
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'courier_ledger', filter: `courier_id=eq.${uid}` }, () => load())
      .subscribe();
    const poll = setInterval(load, 20000);
    return () => { supabase.removeChannel(ch); clearInterval(poll); };
  }, [uid, load]);

  const verified = courier?.verification === 'active';
  const blocked = bal.owed >= rules.courierDebtLimit;
  const tracking = verified && (!!courier?.online || !!active);

  // GPS watch + 8 s heartbeat (courier_locations feeds matching and customer tracking)
  useEffect(() => {
    if (!tracking || !uid) { setGps('idle'); return; }
    if (!('geolocation' in navigator)) { setGps('unavailable'); return; }
    setGps('waiting');
    const beat = async () => {
      const p = posRef.current; if (!p) return;
      await supabase.from('courier_locations').upsert({ courier_id: uid, geo: `SRID=4326;POINT(${p.lng} ${p.lat})`, heading: p.heading, updated_at: new Date().toISOString() });
    };
    let first = true;
    const wid = navigator.geolocation.watchPosition(
      (g) => {
        posRef.current = { lat: g.coords.latitude, lng: g.coords.longitude, heading: Number.isFinite(g.coords.heading as number) ? (g.coords.heading as number) : null };
        setPos({ lat: g.coords.latitude, lng: g.coords.longitude }); setGps('ok');
        if (first) { first = false; beat(); }
      },
      (e) => setGps(e.code === 1 ? 'denied' : 'unavailable'),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    );
    const iv = setInterval(beat, 8000);
    return () => { navigator.geolocation.clearWatch(wid); clearInterval(iv); };
  }, [tracking, uid]);

  const setOnline = useCallback(async (on: boolean) => {
    if (!uid) return;
    if (on) {
      if (!('geolocation' in navigator)) { setGps('unavailable'); return; }
      // ask for permission up-front so a denied GPS never leaves the courier "online"
      const ok = await new Promise<boolean>((res) => navigator.geolocation.getCurrentPosition(() => res(true), (e) => { setGps(e.code === 1 ? 'denied' : 'unavailable'); res(false); }, { timeout: 15000, maximumAge: 30000 }));
      if (!ok) return;
    }
    setCourier((c) => (c ? { ...c, online: on } : c));
    const { error } = await supabase.from('couriers').update({ online: on }).eq('id', uid);
    if (error) setCourier((c) => (c ? { ...c, online: !on } : c));
    await load();
  }, [uid, load]);

  // a courier with a debt over the limit is taken offline
  useEffect(() => { if (blocked && courier?.online && !active) setOnline(false); }, [blocked, courier?.online, active, setOnline]);

  const { offers, reload: reloadOffers } = useOffers(verified ? uid : undefined);
  const incoming = useMemo(() => (courier?.online && !blocked && !active ? offers : []), [offers, courier?.online, blocked, active]);
  const seen = useRef(new Set<string>());
  useEffect(() => {
    const fresh = incoming.filter((o) => !seen.current.has(o.id));
    if (!fresh.length) return;
    fresh.forEach((o) => seen.current.add(o.id));
    vibrate([250, 120, 250, 120, 400]); beep(fresh.some((o) => !o.is_pool) ? 4 : 2);
  }, [incoming]);

  if (!profile || !uid || !ready) return <Spinner label={t('loading')} />;
  const refreshProfile = async () => { await refresh(); await load(); };
  if (!courier || profile.role !== 'courier' || courier.verification !== 'active') {
    return <Gate profile={profile} courier={courier} owed={bal.owed} onChanged={refreshProfile} />;
  }
  const value: CourierCtx = { userId: uid, profile, courier, rules, owed: bal.owed, codToday: bal.cod, blocked, activeOrder: active, gps, pos, incoming, reloadOffers, setOnline, reload: load, refreshProfile };
  return <Ctx.Provider value={value}>{children}<OfferOverlay /></Ctx.Provider>;
}
