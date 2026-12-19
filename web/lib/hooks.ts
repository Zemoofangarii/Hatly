'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import type { Notification, Offer, Order, OrderItem, Profile, Role } from './types';

export function useSession() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);
  return { session, ready };
}

/** Redirects to /login when signed out, and to the right home when the role doesn't match. */
export function useProfile(required?: Role) {
  const { session, ready } = useSession();
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  useEffect(() => {
    if (!ready) return;
    if (!session) { router.replace(`/login?next=${encodeURIComponent(location.pathname)}&role=${required ?? 'customer'}`); return; }
    supabase.from('profiles').select('*').eq('id', session.user.id).single().then(({ data }) => {
      if (!data) return;
      if (required && data.role !== required) {
        // a signed-in customer opening /d becomes a courier applicant; others get redirected
        if (required === 'courier' && data.role === 'customer') { setProfile(data as Profile); return; }
        router.replace(data.role === 'admin' ? '/admin' : data.role === 'courier' ? '/d' : '/c'); return;
      }
      setProfile(data as Profile);
    });
  }, [ready, session, required, router]);
  const refresh = useCallback(async () => {
    if (!session) return;
    const { data } = await supabase.from('profiles').select('*').eq('id', session.user.id).single();
    if (data) setProfile(data as Profile);
  }, [session]);
  return { profile, session, refresh, loading: !profile };
}

/** One order + its items, kept live through Realtime. */
export function useOrder(id: string) {
  const [order, setOrder] = useState<Order | null>(null);
  const [items, setItems] = useState<OrderItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const [o, i] = await Promise.all([
      supabase.from('orders').select('*').eq('id', id).single(),
      supabase.from('order_items').select('*').eq('order_id', id).order('position'),
    ]);
    if (o.error) { setError(o.error.message); return; }
    setOrder(o.data as Order); setItems((i.data ?? []) as OrderItem[]);
  }, [id]);
  useEffect(() => {
    load();
    const ch = supabase.channel(`order:${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: `id=eq.${id}` }, () => load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'order_items', filter: `order_id=eq.${id}` }, () => load())
      .subscribe();
    const poll = setInterval(load, 15000); // safety net if the socket drops
    return () => { supabase.removeChannel(ch); clearInterval(poll); };
  }, [id, load]);
  return { order, items, error, reload: load };
}

/** Pending offers for the signed-in courier (+ pool), live. */
export function useOffers(courierId?: string) {
  const [offers, setOffers] = useState<(Offer & { order?: Order })[]>([]);
  const load = useCallback(async () => {
    if (!courierId) return;
    const { data } = await supabase.from('order_offers').select('*, order:orders(*)').eq('courier_id', courierId).eq('status', 'sent').gt('expires_at', new Date().toISOString());
    setOffers((data ?? []) as any);
  }, [courierId]);
  useEffect(() => {
    load();
    if (!courierId) return;
    const ch = supabase.channel(`offers:${courierId}`).on('postgres_changes', { event: '*', schema: 'public', table: 'order_offers', filter: `courier_id=eq.${courierId}` }, () => load()).subscribe();
    const poll = setInterval(load, 5000);
    return () => { supabase.removeChannel(ch); clearInterval(poll); };
  }, [courierId, load]);
  return { offers, reload: load };
}

export function useNotifications(userId?: string) {
  const [list, setList] = useState<Notification[]>([]);
  const load = useCallback(async () => {
    if (!userId) return;
    const { data } = await supabase.from('notifications').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(60);
    setList((data ?? []) as Notification[]);
  }, [userId]);
  useEffect(() => {
    load();
    if (!userId) return;
    const ch = supabase.channel(`notif:${userId}`).on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }, () => load()).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [userId, load]);
  const unread = list.filter((n) => !n.read_at).length;
  const pendingActions = list.filter((n) => n.action_required && !n.acked_at);
  return { list, unread, pendingActions, reload: load };
}

/** Ticking clock for countdowns. */
export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), intervalMs); return () => clearInterval(i); }, [intervalMs]);
  return now;
}
export const secondsLeft = (iso: string | null | undefined, now: number) => (iso ? Math.max(0, Math.ceil((new Date(iso).getTime() - now) / 1000)) : 0);
export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** Parse PostGIS geography returned by PostgREST (GeoJSON when requested via ::json, else EWKB hex). */
export function parsePoint(v: any): { lat: number; lng: number } | null {
  if (!v) return null;
  if (typeof v === 'object' && v.coordinates) return { lng: v.coordinates[0], lat: v.coordinates[1] };
  if (typeof v === 'string' && /^[0-9a-f]+$/i.test(v) && v.length >= 42) {
    const b = new Uint8Array(v.match(/.{2}/g)!.map((h) => parseInt(h, 16)));
    const dv = new DataView(b.buffer); const le = b[0] === 1; const hasSrid = (dv.getUint32(1, le) & 0x20000000) !== 0;
    const o = 5 + (hasSrid ? 4 : 0);
    return { lng: dv.getFloat64(o, le), lat: dv.getFloat64(o + 8, le) };
  }
  return null;
}
export function useLatest<T>(v: T) { const r = useRef(v); r.current = v; return r; }
