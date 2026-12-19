'use client';
import { useMemo } from 'react';
import { supabase } from '@/lib/supabase';
import { parsePoint } from '@/lib/hooks';
import { ACTIVE } from '@/lib/status';
import type { Order, Status, Vehicle } from '@/lib/types';
import type { MapPoint } from '@/components/MapLazy';
import { ageMin, namesFor, ok, useQuery, useRealtime } from './kit';

export interface LiveCourier { id: string; name: string; vehicle: Vehicle; lat: number; lng: number; updated_at: string; orderId: string | null }
export interface Attn { order: Order; reason: 'NO_ACCEPT' | 'NO_COURIERS' | 'NO_SHOW' | 'RECEIPT' | 'COURIER_SILENT'; mins: number }

export async function loadLive() {
  const orders = await ok<Order[]>(supabase.from('orders').select('*').in('status', ACTIVE).order('created_at', { ascending: false }).limit(300));
  const locs = await ok<any[]>(supabase.from('courier_locations').select('*'));
  const cids = locs.map((l) => l.courier_id);
  const couriers = cids.length ? await ok<any[]>(supabase.from('couriers').select('id, vehicle, online').in('id', cids)) : [];
  const names = await namesFor([...cids, ...orders.map((o) => o.customer_id)]);
  const vmap = Object.fromEntries(couriers.map((c) => [c.id, c]));
  const byCourier = Object.fromEntries(orders.filter((o) => o.courier_id).map((o) => [o.courier_id!, o.id]));
  const live: LiveCourier[] = locs.flatMap((l) => {
    const p = parsePoint(l.geo); const c = vmap[l.courier_id];
    return p && c ? [{ id: l.courier_id, name: names[l.courier_id] ?? '—', vehicle: c.vehicle as Vehicle, lat: p.lat, lng: p.lng, updated_at: l.updated_at, orderId: byCourier[l.courier_id] ?? null }] : [];
  });
  return { orders, couriers: live, names };
}

export function useLiveOps() {
  const q = useQuery(loadLive, [], 12000);
  useRealtime(['orders', 'courier_locations'], q.reload, 'live');
  return q;
}

export function attention(orders: Order[], couriers: LiveCourier[], now = Date.now()): Attn[] {
  const out: Attn[] = [];
  const stale = (iso: string) => ageMin(iso, now);
  for (const o of orders) {
    const m = stale(o.updated_at);
    const s: Status = o.status;
    if (s === 'AWAITING_ACCEPTANCE' && m > 2) out.push({ order: o, reason: 'NO_ACCEPT', mins: m });
    else if (s === 'NO_COURIERS') out.push({ order: o, reason: 'NO_COURIERS', mins: m });
    else if (s === 'NO_SHOW_REVIEW') out.push({ order: o, reason: 'NO_SHOW', mins: m });
    else if (s === 'RECEIPT_APPROVAL' && m > 3) out.push({ order: o, reason: 'RECEIPT', mins: m });
  }
  for (const c of couriers) {
    if (c.orderId && stale(c.updated_at) > 2) {
      const o = orders.find((x) => x.id === c.orderId); if (o) out.push({ order: o, reason: 'COURIER_SILENT', mins: stale(c.updated_at) });
    }
  }
  return out.sort((a, b) => b.mins - a.mins);
}

export function useMapPoints(orders: Order[], couriers: LiveCourier[]): MapPoint[] {
  return useMemo(() => {
    const pts: MapPoint[] = [];
    for (const o of orders) {
      const p = parsePoint((o as any).pickup_geo); const d = parsePoint((o as any).dropoff_geo);
      if (p) pts.push({ lat: p.lat, lng: p.lng, kind: 'shop', label: o.code });
      if (d) pts.push({ lat: d.lat, lng: d.lng, kind: 'home', label: o.code });
    }
    for (const c of couriers) pts.push({ lat: c.lat, lng: c.lng, kind: 'courier', vehicle: c.vehicle, label: c.name.split(' ')[0] });
    return pts;
  }, [orders, couriers]);
}
