import { supabase } from './supabase';
import type { CourierCandidate, Quote } from './types';

export class ApiError extends Error {
  constructor(public code: string, public status: number, public extra: Record<string, any> = {}) { super(code); }
}

/** Call an Edge Function; errors come back as ApiError with a stable `code` (see core/HatlyError + HttpError). */
export async function fn<T = any>(name: string, body: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    let payload: any = {};
    try { payload = await (error as any).context?.json?.(); } catch { /* ignore */ }
    throw new ApiError(payload?.error ?? 'NETWORK', (error as any).context?.status ?? 0, payload ?? {});
  }
  return data as T;
}

/** apply_order_event RPC (runs as the signed-in user). Throws ApiError with the SQL exception text as code. */
export async function orderEvent(orderId: string, event: string, payload: Record<string, unknown> = {}) {
  const { data, error } = await supabase.rpc('apply_order_event', { p_order: orderId, p_event: event, p_payload: payload });
  if (error) throw new ApiError((error.message ?? 'ERROR').split('\n')[0].trim(), 422, { details: error.details });
  return data;
}

export const api = {
  quote: (b: any) => fn<Quote>('quote', b),
  createOrder: (b: any) => fn<{ order_id: string; code: string; quote: Quote }>('create-order', b),
  matchCouriers: (order_id: string) => fn<{ couriers: CourierCandidate[]; quote_fee: number }>('match-couriers', { order_id }),
  requestCourier: (b: { order_id: string; courier_id?: string; mode?: 'single' | 'pool'; accept_fee?: number }) => fn('request-courier', b),
  changeShop: (order_id: string, pickup: { lat: number; lng: number; label: string }) => fn('change-shop', { order_id, pickup }),
  declineOffer: (order_id: string, reason?: string) => fn('decline-offer', { order_id, reason }),
  settle: (b: { courier_id: string; amount: number; method: string; reference?: string; note?: string }) => fn<{ balance: number }>('settle-balance', b),
  courierAction: (b: { courier_id: string; action: 'approve' | 'reject' | 'suspend' | 'reinstate'; reason?: string }) => fn('admin-courier', b),
};

/** Human message for an error code, per language (falls back to the code). */
const MSG: Record<string, [string, string]> = {
  NOT_SERVICEABLE_WEIGHT: ['This order is too heavy for our couriers. Split it into smaller orders.', 'الطلب تقيل على مناديبنا. قسّمه لأكتر من طلب.'],
  NOT_SERVICEABLE_DISTANCE: ['This is too far for delivery.', 'المسافة بعيدة أوي للتوصيل.'],
  NOT_SERVICEABLE_VEHICLE: ['No vehicle can take this order.', 'مفيش وسيلة توصيل مناسبة للطلب.'],
  RECEIPT_ESTIMATE_TOO_HIGH: ['Estimated items are above 1,500 EGP. Split the order.', 'قيمة المشتريات فوق 1500 ج.م. قسّم الطلب.'],
  OUTSIDE_SERVICE_AREA: ['We don’t deliver there yet.', 'مش بنوصّل للمنطقة دي لسه.'],
  WEIGHT_REQUIRED: ['Enter the estimated weight in kg.', 'اكتب الوزن التقريبي بالكيلو.'],
  TOO_MANY_ACTIVE_ORDERS: ['You already have 3 active orders.', 'عندك 3 طلبات شغالة بالفعل.'],
  QUOTE_EXPIRED: ['The price expired. Please review it again.', 'السعر انتهى. راجعه تاني.'],
  COURIER_UNAVAILABLE: ['This courier is no longer available.', 'المندوب ده مبقاش متاح.'],
  NO_COURIERS: ['No couriers available right now.', 'مفيش مناديب متاحين دلوقتي.'],
  PURCHASE_MADE: ['Items were already bought. Contact support.', 'المشتريات اتشترت. كلّم الدعم.'],
  RECEIPT_PHOTO_REQUIRED: ['A receipt photo is required.', 'لازم صورة الفاتورة.'],
  REASON_REQUIRED: ['Please choose a reason.', 'اختار السبب.'],
  WAIT_NOT_ELAPSED: ['Wait 10 minutes and call twice first.', 'استنى 10 دقايق واتصل مرتين الأول.'],
  OVERPAYMENT: ['Amount is more than the balance owed.', 'المبلغ أكبر من الرصيد المستحق.'],
  FORBIDDEN: ['You don’t have permission.', 'مش معاك صلاحية.'],
  INVALID_STATE: ['This order changed. Refreshing…', 'الطلب اتغيّر. جاري التحديث…'],
  NETWORK: ['No connection. Try again.', 'مفيش اتصال. حاول تاني.'],
};
export function errText(e: any, locale: 'ar' | 'en') {
  const code = e?.code ?? e?.message ?? 'ERROR';
  const m = MSG[code];
  return m ? m[locale === 'ar' ? 1 : 0] : (locale === 'ar' ? 'حصلت مشكلة. حاول تاني.' : `Something went wrong (${code}).`);
}
