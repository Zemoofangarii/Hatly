'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { enablePush, pushPermission, pushSupported, refreshDeviceToken } from '@/lib/push';
import { useI18n } from '@/lib/i18n';
import { useNotifications } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { Banner, Button, Card, Empty, Sheet } from './ui';

/** Bell with unread badge. */
export function Bell({ userId, href }: { userId?: string; href: string }) {
  const { unread } = useNotifications(userId);
  return <Link href={href} className="relative grid h-10 w-10 place-items-center rounded-full border border-line bg-white text-lg" aria-label="notifications">🔔{unread > 0 && <span className="absolute -end-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-danger px-1 text-[11px] font-bold text-white">{unread}</span>}</Link>;
}

/** Permission primer (N1). Shows once, after login, when push is possible but not yet decided. */
export function PushPrimer({ courier, userId }: { courier?: boolean; userId?: string }) {
  const { t, locale } = useI18n();
  const [open, setOpen] = useState(false); const [state, setState] = useState<string>('');
  useEffect(() => {
    if (!userId) return;
    refreshDeviceToken(locale);
    if (pushSupported() && pushPermission() === 'default' && !localStorage.getItem('primer-dismissed')) setOpen(true);
  }, [userId, locale]);
  return (
    <Sheet open={open} onClose={() => { localStorage.setItem('primer-dismissed', '1'); setOpen(false); }} title={`🔔 ${t('notifPrimerTitle')}`}>
      <p className="mb-4 text-sm text-muted">{courier ? t('notifPrimerBodyCourier') : t('notifPrimerBody')}</p>
      {state === 'denied' && <Banner tone="amber">{t('notifBlocked')}</Banner>}
      <div className="mt-3 space-y-2">
        <Button onClick={async () => { const r = await enablePush(locale); setState(r); if (r === 'granted') setOpen(false); }}>{t('turnOn')}</Button>
        <Button variant="ghost" onClick={() => { localStorage.setItem('primer-dismissed', '1'); setOpen(false); }}>{t('notNow')}</Button>
      </div>
    </Sheet>
  );
}

/** Notification center (N4): action items pinned on top. */
export function NotificationList({ userId, linkFor }: { userId?: string; linkFor: (n: { order_id: string | null; kind: string }) => string }) {
  const { t } = useI18n();
  const { list, reload } = useNotifications(userId);
  const [tab, setTab] = useState<'all' | 'action'>('all');
  const shown = tab === 'action' ? list.filter((n) => n.action_required && !n.acked_at) : list;
  const actions = shown.filter((n) => n.action_required && !n.acked_at);
  const rest = shown.filter((n) => !(n.action_required && !n.acked_at));
  const read = async (id: number) => { await supabase.rpc('ack_notification', { p_id: id }); reload(); };
  const readAll = async () => { await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', userId!).is('read_at', null); reload(); };
  const Item = ({ n }: { n: any }) => (
    <Link href={linkFor(n)} onClick={() => read(n.id)}>
      <Card tone={n.action_required && !n.acked_at ? 'amber' : undefined} className={!n.read_at ? 'border-brand-500' : ''}>
        <div className="flex items-start justify-between gap-2"><div className="font-bold">{n.title}</div>{!n.read_at && <span className="mt-1.5 h-2 w-2 rounded-full bg-danger" />}</div>
        <div className="text-sm text-muted">{n.body}</div>
        <div className="mt-1 text-[11px] text-slate-400">{new Date(n.created_at).toLocaleString()}</div>
      </Card>
    </Link>
  );
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        {(['all', 'action'] as const).map((k) => <button key={k} onClick={() => setTab(k)} className={`rounded-full px-3 py-1.5 text-sm font-semibold ${tab === k ? 'bg-brand-800 text-white' : 'bg-white border border-line'}`}>{k === 'all' ? t('all') : t('needsAction')}</button>)}
        <button onClick={readAll} className="ms-auto text-xs font-semibold text-brand-700">{t('markRead')}</button>
      </div>
      {shown.length === 0 && <Empty icon="🔔" title={t('noData')} />}
      {actions.map((n) => <Item key={n.id} n={n} />)}
      {rest.map((n) => <Item key={n.id} n={n} />)}
    </div>
  );
}

/** Notification preferences (N2). */
export function NotificationPrefs({ userId }: { userId: string }) {
  const { t } = useI18n();
  const [p, setP] = useState({ orders: true, chat: true, promos: false });
  useEffect(() => { supabase.from('notification_prefs').select('*').eq('user_id', userId).maybeSingle().then(({ data }) => data && setP({ orders: data.orders, chat: data.chat, promos: data.promos })); }, [userId]);
  const set = async (k: keyof typeof p) => { const n = { ...p, [k]: !p[k] }; setP(n); await supabase.from('notification_prefs').upsert({ user_id: userId, ...n, updated_at: new Date().toISOString() }); };
  const Toggle = ({ k, label }: { k: keyof typeof p; label: string }) => (
    <button onClick={() => set(k)} className="flex w-full items-center justify-between py-3"><span className="font-medium">{label}</span><span className={`h-7 w-12 rounded-full p-1 transition ${p[k] ? 'bg-brand-600' : 'bg-slate-300'}`}><span className={`block h-5 w-5 rounded-full bg-white transition ${p[k] ? 'translate-x-5 rtl:-translate-x-5' : ''}`} /></span></button>
  );
  return <Card className="divide-y divide-line"><Toggle k="orders" label={t('orderUpdates')} /><Toggle k="chat" label={t('chatMessages')} /><Toggle k="promos" label={t('offers')} /><p className="pt-3 text-xs text-muted">🔒 {t('alwaysOn')}</p></Card>;
}
