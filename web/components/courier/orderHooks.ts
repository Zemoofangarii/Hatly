'use client';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

export interface OrderEventRow { id: number; event: string; actor: string; from_status: string | null; to_status: string | null; payload: Record<string, any>; at: string }

/** order_events for one order (re-read whenever the order row changes). */
export function useEvents(orderId: string, version?: string) {
  const [events, setEvents] = useState<OrderEventRow[]>([]);
  useEffect(() => { supabase.from('order_events').select('*').eq('order_id', orderId).order('at').then(({ data }) => setEvents((data ?? []) as OrderEventRow[])); }, [orderId, version]);
  return events;
}
export const lastEvent = (events: OrderEventRow[], name: string) => [...events].reverse().find((e) => e.event === name);

/** Small JSON value kept in sessionStorage (the courier cannot UPDATE order_items, so progress lives on the device). */
export function useSessionState<T>(key: string, initial: T) {
  const [v, setV] = useState<T>(initial);
  useEffect(() => { try { const s = sessionStorage.getItem(key); if (s) setV(JSON.parse(s)); } catch { /* ignore */ } }, [key]);
  const set = useCallback((f: T | ((p: T) => T)) => setV((p) => { const n = typeof f === 'function' ? (f as (p: T) => T)(p) : f; try { sessionStorage.setItem(key, JSON.stringify(n)); } catch { /* ignore */ } return n; }), [key]);
  return [v, set] as const;
}

export function useOnlineStatus() {
  const [on, setOn] = useState(true);
  useEffect(() => {
    setOn(navigator.onLine);
    const a = () => setOn(true), b = () => setOn(false);
    window.addEventListener('online', a); window.addEventListener('offline', b);
    return () => { window.removeEventListener('online', a); window.removeEventListener('offline', b); };
  }, []);
  return on;
}
