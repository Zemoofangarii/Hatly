'use client';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import type { LatLng } from './kit';

type Hit = { id: string; name: string; sub: string; lat: number; lng: number };
const TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;

/** Shop name input with Mapbox place search. Picking a result sets the name and the pin. */
export default function ShopSearch({ value, onChange, onPick, near }: {
  value: string; onChange: (v: string) => void; onPick: (p: LatLng, name: string) => void; near?: LatLng;
}) {
  const { locale, t } = useI18n();
  const [hits, setHits] = useState<Hit[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const skip = useRef(false);

  useEffect(() => {
    if (skip.current) { skip.current = false; return; }
    const q = value.trim();
    if (!TOKEN || q.length < 2) { setHits([]); return; }
    let dead = false;
    const h = setTimeout(async () => {
      setBusy(true);
      try {
        const u = new URL(`https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(q)}.json`);
        u.searchParams.set('access_token', TOKEN);
        u.searchParams.set('country', 'eg');
        u.searchParams.set('language', locale === 'ar' ? 'ar' : 'en');
        u.searchParams.set('limit', '6');
        u.searchParams.set('types', 'poi,address,neighborhood,locality');
        if (near) u.searchParams.set('proximity', `${near.lng},${near.lat}`);
        const r = await fetch(u);
        const j = await r.json();
        if (dead) return;
        setHits((j.features ?? []).map((f: any) => ({
          id: f.id, name: f.text, sub: (f.place_name as string).replace(`${f.text}, `, ''),
          lng: f.center[0], lat: f.center[1],
        })));
        setOpen(true);
      } catch { if (!dead) setHits([]); }
      if (!dead) setBusy(false);
    }, 350);
    return () => { dead = true; clearTimeout(h); setBusy(false); };
  }, [value, locale, near?.lat, near?.lng]);

  return (
    <div className="relative">
      <input
        className="min-h-11 w-full rounded-xl border border-line bg-white px-3 text-sm outline-none focus:border-brand-800"
        value={value} onChange={(e) => { onChange(e.target.value); setOpen(true); }}
        onFocus={() => hits.length && setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder={t('c.shopNamePh')} autoComplete="off" />
      {busy && <span className="absolute end-3 top-3 text-xs text-muted">…</span>}
      {open && hits.length > 0 && (
        <ul className="absolute z-[1000] mt-1 max-h-64 w-full overflow-auto rounded-xl border border-line bg-white shadow-lg">
          {hits.map((h) => (
            <li key={h.id}>
              <button type="button" className="block w-full px-3 py-2 text-start hover:bg-gray-50"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => { skip.current = true; onChange(h.name); onPick({ lat: h.lat, lng: h.lng }, h.name); setOpen(false); }}>
                <div className="text-sm font-semibold">📍 {h.name}</div>
                <div className="truncate text-xs text-muted">{h.sub}</div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
