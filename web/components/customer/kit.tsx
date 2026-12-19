'use client';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { parsePoint } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import { Banner } from '@/components/ui';
import type { OrderItem } from '@/lib/types';

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ');
export type LatLng = { lat: number; lng: number };

/** PostGIS EWKT accepted by PostgREST for geography columns. */
export const geoStr = (p: LatLng) => `SRID=4326;POINT(${p.lng} ${p.lat})`;
export const DOKKI: LatLng = { lat: 30.0388, lng: 31.2108 };

// ───────────── storage keys
export const REORDER_KEY = 'c.reorder';
export const NAMES_KEY = 'c.names';
export const ADDR_KEY = 'c.addr';
export type ReorderDraft = { shop?: string; items: { name: string; qty: number; note?: string; must_match?: boolean; est_price?: number | null }[] };
export function saveReorder(items: OrderItem[], shop?: string) {
  const d: ReorderDraft = { shop, items: items.map((i) => ({ name: i.name, qty: i.qty, note: i.note ?? '', must_match: i.must_match, est_price: i.est_price })) };
  sessionStorage.setItem(REORDER_KEY, JSON.stringify(d));
}
export function rememberNames(list: { courier_id: string; name: string }[]) {
  try {
    const cur = JSON.parse(sessionStorage.getItem(NAMES_KEY) ?? '{}');
    for (const c of list) cur[c.courier_id] = c.name;
    sessionStorage.setItem(NAMES_KEY, JSON.stringify(cur));
  } catch { /* ignore */ }
}
export const recallName = (id?: string | null): string | null => {
  if (!id) return null;
  try { return JSON.parse(sessionStorage.getItem(NAMES_KEY) ?? '{}')[id] ?? null; } catch { return null; }
};

// ───────────── online / offline
export function useOnline() {
  const [on, setOn] = useState(true);
  useEffect(() => {
    setOn(navigator.onLine);
    const a = () => setOn(true), b = () => setOn(false);
    window.addEventListener('online', a); window.addEventListener('offline', b);
    return () => { window.removeEventListener('online', a); window.removeEventListener('offline', b); };
  }, []);
  return on;
}
export function OfflineBanner() {
  const { t } = useI18n(); const on = useOnline();
  if (on) return null;
  return <Banner tone="red" title={`📡 ${t('c.offlineTitle')}`}>{t('c.offlineBody')}</Banner>;
}

// ───────────── addresses
export interface Addr { id: string; label: string; line: string; building_notes: string | null; delivery_note: string | null; is_default: boolean; pt: LatLng | null }
export function useAddresses(userId?: string) {
  const [list, setList] = useState<Addr[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    if (!userId) return;
    const { data, error: e } = await supabase.from('addresses').select('*').eq('user_id', userId).order('created_at', { ascending: false });
    if (e) setError(e.message);
    else { setError(null); setList((data ?? []).map((a: any) => ({ id: a.id, label: a.label, line: a.line, building_notes: a.building_notes, delivery_note: a.delivery_note, is_default: a.is_default, pt: parsePoint(a.geo) }))); }
    setLoading(false);
  }, [userId]);
  useEffect(() => { reload(); }, [reload]);
  return { list, loading, error, reload };
}
/** Currently selected delivery address: the one saved in localStorage, else the default, else the first. */
export function pickCurrent(list: Addr[]): Addr | null {
  if (!list.length) return null;
  const id = typeof localStorage !== 'undefined' ? localStorage.getItem(ADDR_KEY) : null;
  return list.find((a) => a.id === id) ?? list.find((a) => a.is_default) ?? list[0];
}

// ───────────── GPS
export function getGps(): Promise<LatLng> {
  return new Promise((res, rej) => {
    if (!('geolocation' in navigator)) return rej(new Error('unsupported'));
    navigator.geolocation.getCurrentPosition((p) => res({ lat: p.coords.latitude, lng: p.coords.longitude }), (e) => rej(e), { enableHighAccuracy: true, timeout: 10000 });
  });
}

/** Static shop suggestions (prefill the shop name only; the customer still pins the exact shop). */
export const CATEGORIES = [
  { key: 'supermarket', icon: '🛒' }, { key: 'pharmacy', icon: '💊' }, { key: 'bakery', icon: '🥖' },
  { key: 'butcher', icon: '🥩' }, { key: 'stationery', icon: '✏️' },
] as const;
export const POPULAR = [
  { name: 'Seoudi Market', km: 1.2 }, { name: 'El Ezaby Pharmacy', km: 0.8 }, { name: 'Gad', km: 1.6 }, { name: 'Abou Tarek', km: 2.1 },
];

export const fmtDate = (iso: string, locale: string) =>
  new Date(iso).toLocaleString(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Signed URL for a private storage object (5 min). */
export function useSignedUrl(bucket: string, path?: string | null) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    setUrl(null);
    if (!path) return;
    let dead = false;
    supabase.storage.from(bucket).createSignedUrl(path, 300).then(({ data }) => { if (!dead) setUrl(data?.signedUrl ?? null); });
    return () => { dead = true; };
  }, [bucket, path]);
  return url;
}

export function Stars({ value, onChange, size = 40 }: { value: number; onChange?: (n: number) => void; size?: number }) {
  return (
    <div className="flex justify-center gap-1" dir="ltr">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" disabled={!onChange} onClick={() => onChange?.(n)} aria-label={`${n}`} style={{ fontSize: size, minWidth: 44, minHeight: 44 }}
          className={n <= value ? 'text-amber-brand' : 'text-slate-300'}>★</button>
      ))}
    </div>
  );
}

export function Toggle({ on, onChange, label, hint }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <button type="button" onClick={() => onChange(!on)} role="switch" aria-checked={on} className="flex min-h-12 w-full items-center justify-between gap-3 text-start">
      <span><span className="block text-sm font-semibold">{label}</span>{hint && <span className="block text-[13px] text-muted">{hint}</span>}</span>
      <span className={cx('h-7 w-12 shrink-0 rounded-full p-1 transition', on ? 'bg-brand-600' : 'bg-slate-300')}>
        <span className={cx('block h-5 w-5 rounded-full bg-white transition', on && 'translate-x-5 rtl:-translate-x-5')} />
      </span>
    </button>
  );
}
