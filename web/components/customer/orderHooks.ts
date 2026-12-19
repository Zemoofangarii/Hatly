'use client';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { parsePoint } from '@/lib/hooks';
import type { Offer } from '@/lib/types';
import { LatLng, recallName } from './kit';

export interface OrderEv { id: number; event: string; actor: string; from_status: string | null; to_status: string | null; payload: Record<string, any>; at: string }

export function useOrderOffers(orderId: string) {
  const [offers, setOffers] = useState<(Offer & { created_at: string })[]>([]);
  const load = useCallback(async () => {
    const { data } = await supabase.from('order_offers').select('*').eq('order_id', orderId).order('created_at', { ascending: false }).limit(30);
    setOffers((data ?? []) as any);
  }, [orderId]);
  useEffect(() => {
    load();
    const ch = supabase.channel(`offers-o:${orderId}`).on('postgres_changes', { event: '*', schema: 'public', table: 'order_offers', filter: `order_id=eq.${orderId}` }, () => load()).subscribe();
    const poll = setInterval(load, 5000);
    return () => { supabase.removeChannel(ch); clearInterval(poll); };
  }, [orderId, load]);
  return offers;
}

export function useOrderEvents(orderId: string) {
  const [events, setEvents] = useState<OrderEv[]>([]);
  const load = useCallback(async () => {
    const { data } = await supabase.from('order_events').select('id,event,actor,from_status,to_status,payload,at').eq('order_id', orderId).order('at', { ascending: true }).limit(200);
    setEvents((data ?? []) as OrderEv[]);
  }, [orderId]);
  useEffect(() => {
    load();
    const ch = supabase.channel(`events:${orderId}`).on('postgres_changes', { event: '*', schema: 'public', table: 'order_events', filter: `order_id=eq.${orderId}` }, () => load()).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [orderId, load]);
  const last = (name: string) => [...events].reverse().find((e) => e.event === name) ?? null;
  return { events, last };
}

/** Courier's display name: cached from the matching list, else the profile (RLS may deny → null). */
export function useCourierName(courierId?: string | null, orderId?: string | null) {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    setName(recallName(courierId));
    if (!courierId) return;
    let dead = false;
    // order_counterpart (migration 0004) exposes first name only, and only for the parties of the order
    if (orderId) supabase.rpc('order_counterpart', { p_order: orderId }).then(({ data }) => { const r = Array.isArray(data) ? data[0] : data; if (!dead && r?.full_name) setName(r.full_name); });
    return () => { dead = true; };
  }, [courierId, orderId]);
  return name;
}

/** Live courier position while the order is active. */
export function useCourierLocation(courierId?: string | null, enabled = true) {
  const [loc, setLoc] = useState<LatLng | null>(null);
  useEffect(() => {
    setLoc(null);
    if (!courierId || !enabled) return;
    let dead = false;
    const load = () => supabase.from('courier_locations').select('geo').eq('courier_id', courierId).maybeSingle().then(({ data }) => { if (!dead && data) setLoc(parsePoint((data as any).geo)); });
    load();
    const ch = supabase.channel(`loc:${courierId}`).on('postgres_changes', { event: '*', schema: 'public', table: 'courier_locations', filter: `courier_id=eq.${courierId}` }, (p: any) => {
      const pt = parsePoint(p.new?.geo); if (pt) setLoc(pt); else load();
    }).subscribe();
    const poll = setInterval(load, 20000);
    return () => { dead = true; supabase.removeChannel(ch); clearInterval(poll); };
  }, [courierId, enabled]);
  return loc;
}
