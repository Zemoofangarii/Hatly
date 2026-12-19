// Shared notification helpers for Edge Functions (Deno). UNTESTED against a live project — see supabase/README.md.
// `core` is copied here by `npm run sync-core` in /core (Edge Functions can't import outside supabase/functions).
import { createClient, SupabaseClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3';
import { render, shouldSend, plan, CATALOG } from './core/index.js';

export const admin = (): SupabaseClient =>
  createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

type Item = { kind: string; userId?: string; role?: string; vars?: Record<string, unknown> };
type Ctx = { orderId?: string; staleWhenLeaves?: string; data?: Record<string, unknown> };

/** Create notification rows (in-app, realtime) and schedule push / SMS deliveries. */
export async function createNotifications(db: SupabaseClient, items: Item[], ctx: Ctx = {}) {
  for (const it of items) {
    const recipients: string[] = it.userId
      ? [it.userId]
      : ((await db.from('profiles').select('id').eq('role', 'admin').eq('blocked', false)
          .in('admin_role', ['super', it.role ?? 'ops'])).data ?? []).map((r) => r.id);

    for (const uid of recipients) {
      const [{ data: prof }, { data: prefs }, { data: tokens }] = await Promise.all([
        db.from('profiles').select('locale, phone').eq('id', uid).single(),
        db.from('notification_prefs').select('*').eq('user_id', uid).maybeSingle(),
        db.from('device_tokens').select('id').eq('user_id', uid).lt('failed_count', 5),
      ]);
      if (!shouldSend(it.kind, prefs ?? {})) continue;

      const text = render(it.kind, prof?.locale ?? 'ar', it.vars ?? {});
      const p = plan(it.kind, { hasPushToken: (tokens?.length ?? 0) > 0, hasPhone: !!prof?.phone });
      const cat = (CATALOG as any)[it.kind];

      const { data: n, error } = await db.from('notifications').insert({
        user_id: uid, kind: it.kind, order_id: ctx.orderId ?? null, title: text.title, body: text.body,
        priority: p.priority, action_required: !!cat.action, stale_when_leaves: ctx.staleWhenLeaves ?? null,
        data: { ...(ctx.data ?? {}), orderId: ctx.orderId, kind: it.kind, ...(p.collapseKey ? { collapse: p.collapseKey } : {}) },
        payload: it.vars ?? {},
      }).select('id').single();
      if (error) { console.error('notif insert', error); continue; }

      const rows: any[] = [];
      if (p.channels.includes('push')) rows.push({ notification_id: n.id, channel: 'push' });
      if (p.channels.includes('sms')) rows.push({ notification_id: n.id, channel: 'sms' });
      if (p.smsFallbackAfterSec) {
        rows.push({ notification_id: n.id, channel: 'sms', send_after: new Date(Date.now() + p.smsFallbackAfterSec * 1000).toISOString() });
      }
      if (rows.length) await db.from('notification_deliveries').insert(rows.map((r) => ({ ...r, channel: r.channel })));
    }
  }
}

/** Send every due delivery. Called right after creating notifications and by the sweeper. */
export async function deliverPending(db: SupabaseClient, limit = 100) {
  const { data: due } = await db.from('notification_deliveries')
    .select('id, channel, attempts, notification_id, notifications(id, user_id, title, body, priority, data, read_at, acked_at, action_required, stale_when_leaves, order_id, created_at)')
    .eq('status', 'pending').lte('send_after', new Date().toISOString()).limit(limit);

  webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT')!, Deno.env.get('VAPID_PUBLIC')!, Deno.env.get('VAPID_PRIVATE')!);

  for (const d of due ?? []) {
    const n: any = d.notifications;
    const done = (status: string, extra: Record<string, unknown> = {}) =>
      db.from('notification_deliveries').update({ status, attempts: d.attempts + 1, sent_at: new Date().toISOString(), ...extra }).eq('id', d.id);

    // Skip fallbacks that are no longer useful: already read/acked, or the order moved on.
    if (d.channel === 'sms' && (n.acked_at || n.read_at)) { await done('skipped'); continue; }
    if (n.stale_when_leaves && n.order_id) {
      const { data: o } = await db.from('orders').select('status').eq('id', n.order_id).single();
      if (o && o.status !== n.stale_when_leaves) { await done('skipped'); continue; }
    }
    // Skip push whose TTL has passed (e.g. an offer older than 45 s)
    const ttl = (CATALOG as any)[n.data?.kind]?.ttlSec;
    if (ttl && Date.now() - new Date(n.created_at).getTime() > ttl * 1000 && d.channel === 'push') { await done('skipped'); continue; }

    try {
      if (d.channel === 'push') await sendPush(db, n);
      else await sendSms(db, n);
      await done('sent');
    } catch (e) {
      const attempts = d.attempts + 1;
      await db.from('notification_deliveries').update({
        status: attempts >= 3 ? 'failed' : 'pending', attempts, last_error: String(e),
        send_after: new Date(Date.now() + 20_000 * attempts).toISOString(),
      }).eq('id', d.id);
    }
  }
}

async function sendPush(db: SupabaseClient, n: any) {
  const { data: tokens } = await db.from('device_tokens').select('id, token, kind').eq('user_id', n.user_id).lt('failed_count', 5);
  if (!tokens?.length) throw new Error('NO_DEVICE_TOKENS');
  const payload = JSON.stringify({ title: n.title, body: n.body, data: n.data, tag: n.data?.collapse ?? `n${n.id}`, urgency: n.priority });
  let ok = 0;
  for (const t of tokens) {
    try {
      if (t.kind === 'webpush') {
        await webpush.sendNotification(JSON.parse(t.token), payload, { TTL: 3600, urgency: n.priority === 'normal' ? 'normal' : 'high' });
      } else {
        await sendFcm(t.token, n);
      }
      ok++;
    } catch (e: any) {
      const gone = e?.statusCode === 404 || e?.statusCode === 410 || String(e).includes('UNREGISTERED');
      const { data: cur } = await db.from('device_tokens').select('failed_count').eq('id', t.id).single();
      await db.from('device_tokens').update({ failed_count: gone ? 99 : (cur?.failed_count ?? 0) + 1 }).eq('id', t.id);
    }
  }
  if (!ok) throw new Error('ALL_TOKENS_FAILED');
}

async function sendFcm(token: string, n: any) {
  // FCM HTTP v1: set FCM_ACCESS_TOKEN via a scheduled job or use google-auth-library to mint it from a service account.
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${Deno.env.get('FCM_PROJECT_ID')}/messages:send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${Deno.env.get('FCM_ACCESS_TOKEN')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: { token, notification: { title: n.title, body: n.body }, data: Object.fromEntries(Object.entries(n.data ?? {}).map(([k, v]) => [k, String(v)])),
      android: { priority: n.priority === 'normal' ? 'NORMAL' : 'HIGH', collapse_key: n.data?.collapse, notification: { channel_id: n.priority === 'normal' ? 'default' : 'urgent' } } } }),
  });
  if (!res.ok) throw new Error(`FCM ${res.status} ${await res.text()}`);
}

async function sendSms(db: SupabaseClient, n: any) {
  const { data: p } = await db.from('profiles').select('phone').eq('id', n.user_id).single();
  if (!p?.phone) throw new Error('NO_PHONE');
  // Provider-agnostic: point SMS_ENDPOINT at your Egyptian SMS gateway / Twilio-compatible API.
  const sid = Deno.env.get('TWILIO_SID'), tok = Deno.env.get('TWILIO_TOKEN');
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: 'Basic ' + btoa(`${sid}:${tok}`), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ To: p.phone, From: Deno.env.get('SMS_FROM')!, Body: `Hatly: ${n.title} — ${n.body}` }),
  });
  if (!res.ok) throw new Error(`SMS ${res.status}`);
}
