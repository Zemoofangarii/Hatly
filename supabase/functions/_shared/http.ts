// Common helpers for user-facing Edge Functions. Deploy these WITH JWT verification (default).
import { createClient, SupabaseClient } from 'npm:@supabase/supabase-js@2';

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
export class HttpError extends Error {
  constructor(public status: number, public code: string, public extra: Record<string, unknown> = {}) { super(code); }
}

/** Wrap a handler: CORS, JSON body, error mapping (HatlyError from core → 422, HttpError → its status). */
export function handler(fn: (ctx: { req: Request; body: any; user: { id: string }; userDb: SupabaseClient; db: SupabaseClient }) => Promise<unknown>) {
  Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
    try {
      const auth = req.headers.get('Authorization') ?? '';
      const url = Deno.env.get('SUPABASE_URL')!;
      // client acting AS the user (RLS + auth.uid() work inside rpc)
      const userDb = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
      const { data: { user } } = await userDb.auth.getUser();
      if (!user) throw new HttpError(401, 'UNAUTHENTICATED');
      // privileged client — only used after we have verified the caller ourselves
      const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
      const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
      return json(await fn({ req, body, user, userDb, db }));
    } catch (e: any) {
      if (e instanceof HttpError) return json({ error: e.code, ...e.extra }, e.status);
      if (e?.code && typeof e.code === 'string' && e.code === e.code.toUpperCase()) return json({ error: e.code, message: e.message, ...pick(e) }, 422); // core HatlyError
      console.error(e);
      return json({ error: 'INTERNAL', message: String(e?.message ?? e) }, 500);
    }
  });
}
const pick = (e: any) => Object.fromEntries(['max', 'maxKg', 'rejected', 'event', 'status'].filter((k) => k in e).map((k) => [k, e[k]]));

export const need = (cond: unknown, status: number, code: string, extra = {}) => { if (!cond) throw new HttpError(status, code, extra); };

// ───────────── geo
export type LatLng = { lat: number; lng: number };
const R = 6371;
export function haversineKm(a: LatLng, b: LatLng) {
  const t = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(t(b.lat - a.lat) / 2) ** 2 + Math.cos(t(a.lat)) * Math.cos(t(b.lat)) * Math.sin(t(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
/**
 * Road distance in km. Order of preference: Mapbox Directions (MAPBOX_TOKEN) → Google Distance Matrix (GOOGLE_MAPS_KEY)
 * → straight line × 1.3. Any provider failure silently falls through so ordering never breaks.
 */
export async function roadKm(a: LatLng, b: LatLng): Promise<number> {
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const mb = Deno.env.get('MAPBOX_TOKEN');
  if (mb) {
    try {
      const r = await fetch(`https://api.mapbox.com/directions/v5/mapbox/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=false&access_token=${mb}`, { signal: AbortSignal.timeout(4000) });
      const j = await r.json();
      const m = j?.routes?.[0]?.distance;
      if (typeof m === 'number' && m > 0) return Math.max(0.1, round2(m / 1000));
    } catch (_) { /* fall through */ }
  }
  const key = Deno.env.get('GOOGLE_MAPS_KEY');
  if (key) {
    try {
      const r = await fetch(`https://maps.googleapis.com/maps/api/distancematrix/json?origins=${a.lat},${a.lng}&destinations=${b.lat},${b.lng}&mode=driving&key=${key}`, { signal: AbortSignal.timeout(4000) });
      const j = await r.json();
      const m = j?.rows?.[0]?.elements?.[0]?.distance?.value;
      if (m) return round2(m / 1000);
    } catch (_) { /* fall through */ }
  }
  return Math.max(0.1, round2(haversineKm(a, b) * 1.3));
}
const SPEED = { foot: 5, bicycle: 14, motorbike: 25 } as Record<string, number>;
export const etaMin = (km: number, vehicle: string) => Math.max(1, Math.round((km / (SPEED[vehicle] ?? 14)) * 60) + 1);

export const wkt = (p: LatLng) => `SRID=4326;POINT(${p.lng} ${p.lat})`;
export async function activeRules(db: SupabaseClient) {
  const { data, error } = await db.from('pricing_rule_sets').select('version, rules').eq('status', 'active').is('zone_id', null).single();
  if (error || !data) throw new HttpError(503, 'NO_ACTIVE_PRICING_RULES');
  return { ...data.rules, version: data.version };
}
