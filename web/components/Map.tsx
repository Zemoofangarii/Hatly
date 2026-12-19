'use client';
import { useEffect, useRef } from 'react';
import 'leaflet/dist/leaflet.css';

export type MapPoint = { lat: number; lng: number; kind: 'shop' | 'home' | 'courier' | 'pin'; label?: string; vehicle?: 'foot' | 'bicycle' | 'motorbike' };
const EMOJI = { foot: '🚶', bicycle: '🚲', motorbike: '🏍️' };
const CAIRO: [number, number] = [30.0444, 31.2357];

/** Leaflet map (OpenStreetMap tiles). `onPick` makes it tappable (drops a pin). Created client-side only. */
export default function MapView({ points = [], route, height = 220, onPick, circle, center }: {
  points?: MapPoint[]; route?: [number, number][]; height?: number; onPick?: (p: { lat: number; lng: number }) => void;
  circle?: { lat: number; lng: number; meters: number }; center?: { lat: number; lng: number };
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<any>(null);
  const layer = useRef<any>(null);
  const L = useRef<any>(null);
  const pick = useRef(onPick); pick.current = onPick;

  useEffect(() => {
    let dead = false;
    (async () => {
      const leaflet = (await import('leaflet')).default; L.current = leaflet;
      if (dead || !el.current || map.current) return;
      map.current = leaflet.map(el.current, { zoomControl: false, attributionControl: true }).setView(center ? [center.lat, center.lng] : CAIRO, 14);
      map.current.attributionControl.setPrefix(false);
      const mb = process.env.NEXT_PUBLIC_MAPBOX_TOKEN; // public (pk.) token: safe in the browser, restrict it by URL in the Mapbox dashboard
      if (mb) {
        leaflet.tileLayer(`https://api.mapbox.com/styles/v1/mapbox/streets-v12/tiles/512/{z}/{x}/{y}@2x?access_token=${mb}`,
          { tileSize: 512, zoomOffset: -1, maxZoom: 19, attribution: '© <a href="https://www.mapbox.com/about/maps/">Mapbox</a> © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map.current);
      } else {
        leaflet.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map.current);
      }
      layer.current = leaflet.layerGroup().addTo(map.current);
      map.current.on('click', (e: any) => pick.current?.({ lat: e.latlng.lat, lng: e.latlng.lng }));
      draw();
    })();
    return () => { dead = true; map.current?.remove(); map.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function draw() {
    const m = map.current, l = L.current; if (!m || !l) return;
    layer.current.clearLayers();
    const bounds: [number, number][] = [];
    for (const p of points) {
      const html = p.kind === 'courier'
        ? `<div style="background:#0f172a;color:#fff;border-radius:999px;padding:3px 8px;font-size:12px;font-weight:700;white-space:nowrap">${EMOJI[p.vehicle ?? 'bicycle']} ${p.label ?? ''}</div>`
        : `<div style="width:18px;height:18px;border-radius:50%;border:3px solid #fff;box-shadow:0 1px 4px #0006;background:${p.kind === 'shop' ? '#f59e0b' : p.kind === 'home' ? '#065f46' : '#ef4444'}"></div>`;
      l.marker([p.lat, p.lng], { icon: l.divIcon({ html, className: '', iconSize: p.kind === 'courier' ? undefined : [18, 18], iconAnchor: p.kind === 'courier' ? undefined : [9, 9] }) }).addTo(layer.current);
      bounds.push([p.lat, p.lng]);
    }
    if (route?.length) { l.polyline(route, { color: '#10b981', weight: 4, dashArray: '2 8' }).addTo(layer.current); route.forEach((r) => bounds.push(r)); }
    if (circle) l.circle([circle.lat, circle.lng], { radius: circle.meters, color: '#10b981', weight: 1.5, dashArray: '4', fillOpacity: 0.08 }).addTo(layer.current);
    if (bounds.length > 1) m.fitBounds(bounds, { padding: [32, 32], maxZoom: 16 });
    else if (bounds.length === 1) m.setView(bounds[0], 15);
    setTimeout(() => m.invalidateSize(), 50);
  }
  useEffect(draw, [JSON.stringify(points), JSON.stringify(route), JSON.stringify(circle)]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={el} style={{ height }} className="w-full overflow-hidden rounded-2xl border border-line bg-slate-100" />;
}
