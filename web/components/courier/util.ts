import { supabase } from '@/lib/supabase';
import type { Order, Status } from '@/lib/types';

/** Defaults mirror pricing_rule_sets.rules (seed in 0001). The live values are fetched in the provider. */
export const DEFAULT_RULES = {
  commissionRate: 0.15, minCourierPayout: 25, courierDebtLimit: 500, offerTimeoutSec: 45, noShowWaitMin: 10, waitFeeAfterMin: 5,
  substitutionTimeoutSec: 180, receiptTolerancePct: 0.25, receiptToleranceFlat: 30, receiptPhotoThreshold: 300, receiptNoEstimateAllowance: 150,
};
export type Rules = typeof DEFAULT_RULES;

export const COURIER_ACTIVE: Status[] = ['ASSIGNED', 'AT_SHOP', 'SUBSTITUTION_PENDING', 'SHOP_CLOSED_PENDING', 'RECEIPT_APPROVAL', 'ON_THE_WAY', 'AT_DROPOFF', 'NO_SHOW_REVIEW'];

/** Courier payout for a quoted fee: 85% rounded, min 25, plus the far-pickup bonus. */
export const basePayout = (fee: number, r: Rules) => Math.max(Math.round(fee * (1 - r.commissionRate)), r.minCourierPayout);
export const payoutFor = (fee: number, bonus: number, r: Rules) => basePayout(fee, r) + (bonus || 0);
/** Highest receipt that needs no customer approval. */
export const allowedReceipt = (est: number, r: Rules) => (est === 0 ? r.receiptNoEstimateAllowance : Math.round(Math.max(est * (1 + r.receiptTolerancePct), est + r.receiptToleranceFlat)));

export function vibrate(p: number | number[]) { try { navigator.vibrate?.(p); } catch { /* unsupported */ } }
let audio: AudioContext | null = null;
/** Short WebAudio beeps (no asset files). */
export function beep(times = 2) {
  try {
    const AC = window.AudioContext ?? (window as any).webkitAudioContext; if (!AC) return;
    audio = audio ?? new AC();
    for (let i = 0; i < times; i++) {
      const o = audio.createOscillator(), g = audio.createGain(); const t0 = audio.currentTime + i * 0.28;
      o.frequency.value = i % 2 ? 660 : 880; g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
      o.connect(g).connect(audio.destination); o.start(t0); o.stop(t0 + 0.24);
    }
  } catch { /* autoplay blocked */ }
}

export const navUrl = (p: { lat: number; lng: number }) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;
export const startOfDay = (d = new Date()) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
export const fmtTime = (iso: string | null | undefined, locale: string) => (iso ? new Date(iso).toLocaleTimeString(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', { hour: '2-digit', minute: '2-digit' }) : '');
export const fmtDay = (d: Date, locale: string, opt: Intl.DateTimeFormatOptions = { weekday: 'short' }) => d.toLocaleDateString(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', opt);

/** Downscale a camera photo to a JPEG blob (falls back to the original file). */
export async function compressImage(file: File, maxPx = 1280): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file); const k = Math.min(1, maxPx / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    const blob: Blob | null = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.8));
    return blob ?? file;
  } catch { return file; }
}
export async function uploadPhoto(bucket: string, folder: string, name: string, file: File): Promise<string> {
  const body = await compressImage(file);
  const path = `${folder}/${name}-${Math.random().toString(36).slice(2, 10)}.jpg`;
  const { error } = await supabase.storage.from(bucket).upload(path, body, { contentType: 'image/jpeg' });
  if (error) throw Object.assign(new Error(error.message), { code: 'UPLOAD_FAILED' });
  return path;
}

export const cashToCollect = (o: Order) => (o.receipt_amount ?? o.estimated_receipt ?? 0) + (o.delivery_fee ?? 0) + (o.extra_fees ?? 0);
