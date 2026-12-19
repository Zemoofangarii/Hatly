'use client';
import { supabase } from './supabase';

const b64ToU8 = (s: string) => { const p = '='.repeat((4 - (s.length % 4)) % 4); const r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...r].map((c) => c.charCodeAt(0))); };

export const pushSupported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export const pushPermission = () => (typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);

export async function registerServiceWorker() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try { return await navigator.serviceWorker.register('/sw.js'); } catch { return null; }
}

/** Ask permission, subscribe, and store the subscription with register_device. Call from a user gesture (primer screen). */
export async function enablePush(locale: string): Promise<'granted' | 'denied' | 'unsupported' | 'error'> {
  if (!pushSupported()) return 'unsupported';
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return 'denied';
  try {
    const reg = (await registerServiceWorker()) ?? (await navigator.serviceWorker.ready);
    const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC;
    if (!key) return 'error';
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(key) }));
    const { error } = await supabase.rpc('register_device', { p_token: JSON.stringify(sub), p_kind: 'webpush', p_locale: locale });
    return error ? 'error' : 'granted';
  } catch { return 'error'; }
}

export async function refreshDeviceToken(locale: string) {
  if (!pushSupported() || Notification.permission !== 'granted') return;
  const reg = await registerServiceWorker();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) await supabase.rpc('register_device', { p_token: JSON.stringify(sub), p_kind: 'webpush', p_locale: locale });
}
