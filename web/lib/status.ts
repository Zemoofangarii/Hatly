import type { Status } from './types';

/** Labels and tone per status. `customer` wording matches the design; `ops` is the admin badge. */
export const STATUS: Record<Status, { en: string; ar: string; tone: 'green' | 'amber' | 'red' | 'gray' | 'blue' }> = {
  DRAFT: { en: 'Draft', ar: 'مسودة', tone: 'gray' },
  MATCHING: { en: 'Matching', ar: 'بنبحث عن مندوب', tone: 'gray' },
  AWAITING_ACCEPTANCE: { en: 'Waiting for courier', ar: 'مستنيين المندوب', tone: 'amber' },
  NO_COURIERS: { en: 'No couriers', ar: 'مفيش مناديب', tone: 'red' },
  ASSIGNED: { en: 'Assigned', ar: 'تم التعيين', tone: 'green' },
  AT_SHOP: { en: 'Buying', ar: 'بيشتري', tone: 'green' },
  SUBSTITUTION_PENDING: { en: 'Needs your answer', ar: 'محتاج ردك', tone: 'amber' },
  SHOP_CLOSED_PENDING: { en: 'Shop closed', ar: 'المحل مقفول', tone: 'amber' },
  RECEIPT_APPROVAL: { en: 'Approve receipt', ar: 'وافق على الفاتورة', tone: 'amber' },
  ON_THE_WAY: { en: 'On the way', ar: 'في الطريق', tone: 'blue' },
  AT_DROPOFF: { en: 'At the door', ar: 'عند الباب', tone: 'blue' },
  NO_SHOW_REVIEW: { en: 'Under review', ar: 'تحت المراجعة', tone: 'red' },
  REASSIGNING: { en: 'Replacing courier', ar: 'بنغيّر المندوب', tone: 'amber' },
  DELIVERED: { en: 'Delivered', ar: 'تم التوصيل', tone: 'green' },
  CANCELED: { en: 'Canceled', ar: 'ملغي', tone: 'gray' },
  FAILED: { en: 'Failed', ar: 'فشل', tone: 'red' },
};
export const ACTIVE: Status[] = ['MATCHING', 'AWAITING_ACCEPTANCE', 'NO_COURIERS', 'ASSIGNED', 'AT_SHOP', 'SUBSTITUTION_PENDING', 'SHOP_CLOSED_PENDING', 'RECEIPT_APPROVAL', 'ON_THE_WAY', 'AT_DROPOFF', 'NO_SHOW_REVIEW', 'REASSIGNING'];
export const isActive = (s: Status) => ACTIVE.includes(s);
export const VEHICLE = { foot: { en: 'On foot', ar: 'مشي', icon: '🚶' }, bicycle: { en: 'Bicycle', ar: 'عجلة', icon: '🚲' }, motorbike: { en: 'Motorbike', ar: 'موتوسيكل', icon: '🏍️' } } as const;
export const TIER = {
  light: { en: 'Light', ar: 'خفيف', range: { en: 'Under 2 kg', ar: 'أقل من 2 كجم' } },
  medium: { en: 'Medium', ar: 'متوسط', range: { en: '2 – 5 kg', ar: '2 – 5 كجم' } },
  heavy: { en: 'Heavy', ar: 'تقيل', range: { en: '5 – 15 kg', ar: '5 – 15 كجم' } },
  xheavy: { en: 'Extra heavy', ar: 'تقيل جدا', range: { en: '15 kg +', ar: '15 كجم +' } },
} as const;
