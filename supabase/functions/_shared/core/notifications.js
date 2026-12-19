import { DEFAULT_RULES } from './rules.js';

/**
 * Notification matrix. Pure functions: the Edge Functions call these, so text and rules live in ONE place.
 * Channels: push (Web Push / FCM), inapp (notifications table + realtime), sms (fallback only for action-required).
 * `action: true` = the user must do something; these can NOT be disabled in preferences and fall back to SMS.
 */

const fmt = (s, v = {}) => s.replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ''));

// kind -> { to, priority, action, channels, ttlSec, ar:[title,body], en:[title,body] }
export const CATALOG = {
  // ── customer
  'offer.new':            { to: 'courier',  priority: 'high', action: true, channels: ['push', 'inapp'], ttlSec: 45, sound: 'offer',
    en: ['New order request', '{shop} → {area} · {km} km · you earn {payout} EGP'],
    ar: ['طلب جديد', '{shop} ← {area} · {km} كم · ربحك {payout} ج.م'] },
  'offer.withdrawn':      { to: 'courier',  priority: 'normal', channels: ['inapp'],
    en: ['Request canceled', 'The customer withdrew this request.'], ar: ['تم إلغاء الطلب', 'العميل سحب الطلب.'] },
  'offer.declined':       { to: 'customer', priority: 'high', action: true, channels: ['push', 'inapp'],
    en: ['{courier} can’t take your order', 'Choose another courier — your list is saved.'],
    ar: ['{courier} مش متاح لطلبك', 'اختار مندوب تاني — قائمتك محفوظة.'] },
  'matching.none':        { to: 'customer', priority: 'normal', action: true, channels: ['push', 'inapp'],
    en: ['No couriers available', 'Try again in a minute or edit your order.'], ar: ['مفيش مناديب متاحين', 'جرّب تاني بعد دقيقة أو عدّل الطلب.'] },
  'order.assigned':       { to: 'customer', priority: 'high', channels: ['push', 'inapp'],
    en: ['{courier} accepted your order', 'Heading to {shop}. About {eta} min.'], ar: ['{courier} قبل طلبك', 'في الطريق إلى {shop}. حوالي {eta} دقيقة.'] },
  'order.shopping':       { to: 'customer', priority: 'normal', channels: ['push', 'inapp'],
    en: ['{courier} is at {shop}', 'Shopping for your items now.'], ar: ['{courier} وصل {shop}', 'بيشتري طلباتك دلوقتي.'] },
  'order.shop_closed':    { to: 'customer', priority: 'high', action: true, channels: ['push', 'inapp'], fallbackAfterSec: 90,
    en: ['{shop} is closed', 'Choose another shop or cancel for free.'], ar: ['{shop} مقفول', 'اختار محل تاني أو الغي من غير رسوم.'] },
  'substitution.ask':     { to: 'customer', priority: 'high', action: true, channels: ['push', 'inapp'], fallbackAfterSec: 90, ttlSec: 180,
    en: ['Item out of stock', '{courier} suggests a replacement. Answer within 3 min.'], ar: ['منتج مش متوفر', '{courier} اقترح بديل. رد خلال 3 دقايق.'] },
  'substitution.reminder':{ to: 'customer', priority: 'high', action: true, channels: ['push'], ttlSec: 90,
    en: ['Still waiting for your answer', 'The item will be skipped in 1½ min.'], ar: ['لسه مستنيين ردك', 'هيتم تخطي المنتج بعد دقيقة ونص.'] },
  'substitution.resolved':{ to: 'courier', priority: 'high', channels: ['push', 'inapp'],
    en: ['Replacement {answer}', 'Continue shopping.'], ar: ['البديل: {answer}', 'كمّل الشراء.'] },
  'receipt.ask':          { to: 'customer', priority: 'high', action: true, channels: ['push', 'inapp'], fallbackAfterSec: 90, ttlSec: 180,
    en: ['Approve the receipt', 'Receipt is {amount} EGP (estimate {estimate}). Approve to continue.'], ar: ['وافق على الفاتورة', 'الفاتورة {amount} ج.م (تقديرك {estimate}). وافق للمتابعة.'] },
  'receipt.approved':     { to: 'courier',  priority: 'high', channels: ['push', 'inapp'],
    en: ['Receipt approved', 'Head to the customer.'], ar: ['تمت الموافقة على الفاتورة', 'اتجه للعميل.'] },
  'receipt.rejected':     { to: 'courier',  priority: 'high', channels: ['push', 'inapp'],
    en: ['Customer asked you to re-check', 'Check the receipt and resubmit.'], ar: ['العميل طلب مراجعة الفاتورة', 'راجع الفاتورة وابعتها تاني.'] },
  'order.on_the_way':     { to: 'customer', priority: 'high', channels: ['push', 'inapp'],
    en: ['{courier} is on the way', 'Cash due: {cash} EGP. Arriving in about {eta} min.'], ar: ['{courier} في الطريق', 'المطلوب كاش: {cash} ج.م. هيوصل خلال {eta} دقيقة.'] },
  'order.at_door':        { to: 'customer', priority: 'high', action: true, channels: ['push', 'inapp'], fallbackAfterSec: 60,
    en: ['{courier} is at your door', 'Cash due: {cash} EGP.'], ar: ['{courier} عند الباب', 'المطلوب كاش: {cash} ج.م.'] },
  'order.waiting_fee':    { to: 'customer', priority: 'high', action: true, channels: ['push', 'sms'],
    en: ['Your courier is waiting', 'A waiting fee starts now. Please come to the door or call {courier}.'], ar: ['المندوب مستنيك', 'بدأت رسوم الانتظار. اتفضل عند الباب أو كلّم {courier}.'] },
  'order.no_show_warning':{ to: 'customer', priority: 'high', action: true, channels: ['push', 'sms'],
    en: ['We can’t reach you', 'Your order may be closed. Call {courier} now.'], ar: ['مش قادرين نوصلك', 'ممكن يتقفل الطلب. كلّم {courier} حالا.'] },
  'order.delivered':      { to: 'customer', priority: 'normal', channels: ['push', 'inapp'],
    en: ['Delivered', 'Rate {courier} and add a tip if you like.'], ar: ['تم التوصيل', 'قيّم {courier} وممكن تسيب إكرامية.'] },
  'order.courier_dropped':{ to: 'customer', priority: 'high', channels: ['push', 'inapp'],
    en: ['Your courier couldn’t continue', 'We’re finding a replacement. Nothing was charged.'], ar: ['المندوب مقدرش يكمّل', 'بندوّر على بديل. مفيش أي رسوم.'] },
  'order.reassigned':     { to: 'customer', priority: 'normal', channels: ['push', 'inapp'],
    en: ['We’re changing your courier', 'A new courier will be assigned shortly.'], ar: ['بنغيّر المندوب', 'هيتعيّن مندوب جديد قريب.'] },
  'order.canceled_admin': { to: 'customer', priority: 'high', channels: ['push', 'inapp'],
    en: ['Order canceled by Hatly', '{reason}'], ar: ['تم إلغاء الطلب من هاتلى', '{reason}'] },
  'order.failed':         { to: 'customer', priority: 'high', channels: ['push', 'inapp'],
    en: ['We couldn’t complete your order', 'Support will contact you.'], ar: ['مقدرناش نكمّل طلبك', 'الدعم هيتواصل معاك.'] },
  'issue.update':         { to: 'customer', priority: 'normal', channels: ['push', 'inapp'],
    en: ['Update on ticket #{ticket}', '{status}'], ar: ['تحديث على التذكرة #{ticket}', '{status}'] },
  'chat.message':         { to: 'any', priority: 'high', channels: ['push', 'inapp'], collapseKey: 'chat',
    en: ['{sender}', '{text}'], ar: ['{sender}', '{text}'] },

  // ── courier
  'order.canceled_customer':{ to: 'courier', priority: 'high', channels: ['push', 'inapp'],
    en: ['Order canceled', '{compensation}'], ar: ['تم إلغاء الطلب', '{compensation}'] },
  'order.reassigned_away':{ to: 'courier',  priority: 'high', channels: ['push', 'inapp'],
    en: ['Order reassigned', 'Ops moved this order to another courier.'], ar: ['تم نقل الطلب', 'العمليات نقلت الطلب لمندوب تاني.'] },
  'order.no_show_resolved':{ to: 'courier', priority: 'normal', channels: ['push', 'inapp'],
    en: ['Support closed the order', '{outcome}'], ar: ['الدعم قفل الطلب', '{outcome}'] },
  'order.wait_prompt':    { to: 'courier',  priority: 'normal', channels: ['inapp'],
    en: ['Still waiting?', 'You can report the customer as unreachable after 10 min and 2 calls.'], ar: ['لسه مستني؟', 'تقدر تبلّغ إن العميل مش بيرد بعد 10 دقايق ومكالمتين.'] },
  'trip.completed':       { to: 'courier',  priority: 'normal', channels: ['push', 'inapp'],
    en: ['Trip complete', 'You earned {payout} EGP.'], ar: ['تمت الرحلة', 'كسبت {payout} ج.م.'] },
  'courier.approved':     { to: 'courier',  priority: 'high', channels: ['push', 'inapp', 'sms'],
    en: ['You’re approved 🎉', 'Go online to start receiving orders.'], ar: ['تمت الموافقة على حسابك', 'افتح الأونلاين وابدأ استقبل الطلبات.'] },
  'courier.rejected':     { to: 'courier',  priority: 'high', action: true, channels: ['push', 'inapp', 'sms'],
    en: ['Application needs changes', '{reason}'], ar: ['طلبك محتاج تعديل', '{reason}'] },
  'courier.suspended':    { to: 'courier',  priority: 'high', channels: ['push', 'inapp', 'sms'],
    en: ['Account suspended', '{reason}'], ar: ['تم إيقاف الحساب', '{reason}'] },
  'courier.debt_warning': { to: 'courier',  priority: 'normal', channels: ['push', 'inapp'],
    en: ['Balance reminder', 'You owe Hatly {owed} EGP. Orders pause at {limit} EGP.'], ar: ['تذكير بالرصيد', 'عليك {owed} ج.م لهاتلى. الطلبات بتقف عند {limit} ج.م.'] },
  'courier.debt_blocked': { to: 'courier',  priority: 'high', action: true, channels: ['push', 'inapp', 'sms'],
    en: ['Orders paused', 'Settle {owed} EGP to receive orders again.'], ar: ['الطلبات متوقفة', 'سدّد {owed} ج.م عشان تستقبل طلبات تاني.'] },
  'courier.settled':      { to: 'courier',  priority: 'normal', channels: ['push', 'inapp'],
    en: ['Payment received', '{amount} EGP settled. Balance: {balance} EGP.'], ar: ['تم استلام الدفعة', 'تم تسوية {amount} ج.م. الرصيد: {balance} ج.م.'] },
  'courier.auto_offline': { to: 'courier',  priority: 'normal', channels: ['push', 'inapp'],
    en: ['You were set offline', 'You missed 3 requests in a row.'], ar: ['تم تحويلك أوفلاين', 'فاتتك 3 طلبات ورا بعض.'] },
  'courier.strike':       { to: 'courier',  priority: 'high', channels: ['push', 'inapp'],
    en: ['Cancellation recorded', '{count} of 3 this week.'], ar: ['تم تسجيل إلغاء', '{count} من 3 هذا الأسبوع.'] },

  // ── admin (always in-app + push to subscribed admins)
  'ops.new_courier':      { to: 'admin', role: 'ops', priority: 'normal', channels: ['inapp'], en: ['New courier application', '{name}'], ar: ['طلب مندوب جديد', '{name}'] },
  'ops.new_issue':        { to: 'admin', role: 'support', priority: 'normal', channels: ['inapp', 'push'], en: ['New issue', 'Order {code}: {type}'], ar: ['مشكلة جديدة', 'الطلب {code}: {type}'] },
  'ops.no_show':          { to: 'admin', role: 'support', priority: 'high', channels: ['inapp', 'push'], en: ['Customer unreachable', 'Order {code} needs a decision.'], ar: ['عميل مش بيرد', 'الطلب {code} محتاج قرار.'] },
  'ops.stuck_order':      { to: 'admin', role: 'ops', priority: 'high', channels: ['inapp', 'push'], en: ['Stuck order', '{code}: {reason}'], ar: ['طلب متعطل', '{code}: {reason}'] },
  'ops.courier_offline':  { to: 'admin', role: 'ops', priority: 'high', channels: ['inapp', 'push'], en: ['Courier offline on active order', '{code} · {minutes} min'], ar: ['مندوب أوفلاين على طلب شغال', '{code} · {minutes} دقيقة'] },
  'ops.no_couriers':      { to: 'admin', role: 'ops', priority: 'normal', channels: ['inapp'], en: ['No couriers in {zone}', '{count} orders in the last 10 min.'], ar: ['مفيش مناديب في {zone}', '{count} طلبات في آخر 10 دقايق.'] },
  'ops.sos':              { to: 'admin', role: 'ops', priority: 'critical', channels: ['inapp', 'push', 'sms'], en: ['SOS from courier', '{name} · order {code}'], ar: ['استغاثة من مندوب', '{name} · الطلب {code}'] },
};

export function render(kind, locale = 'ar', vars = {}) {
  const c = CATALOG[kind];
  if (!c) throw new Error(`UNKNOWN_NOTIFICATION_KIND:${kind}`);
  const [title, body] = c[locale === 'en' ? 'en' : 'ar'];
  return { kind, title: fmt(title, vars), body: fmt(body, vars) };
}

const n = (kind, userId, vars = {}) => ({ kind, userId, vars });

/**
 * Who gets what when an order event is recorded.
 * `order` = state AFTER the event. ctx = { customerId, courierId, shop, area, km, payout, courierName, eta, ... }
 */
export function notificationsFor(event, order, payload = {}, ctx = {}) {
  const C = ctx.customerId ?? order.customerId, K = ctx.courierId ?? order.courierId;
  const v = { shop: ctx.shop, area: ctx.area, km: ctx.km, payout: ctx.payout, courier: ctx.courierName, eta: ctx.eta, code: order.code, cash: ctx.cash };
  const out = [];
  switch (event) {
    case 'request_courier': for (const id of (payload.courierIds ?? [payload.courierId])) if (id) out.push(n('offer.new', id, v)); break;
    case 'withdraw_request': if (payload.courierId) out.push(n('offer.withdrawn', payload.courierId, v)); break;
    case 'courier_accept': out.push(n('order.assigned', C, v)); break;
    case 'offer_declined': case 'offer_expired': out.push(n('offer.declined', C, v)); break;
    case 'no_couriers': out.push(n('matching.none', C, v), { kind: 'ops.no_couriers', role: 'ops', vars: { zone: ctx.zone, count: ctx.recentNoCourier } }); break;
    case 'courier_arrived': out.push(n('order.shopping', C, v)); break;
    case 'shop_closed': out.push(n('order.shop_closed', C, v)); break;
    case 'propose_substitution': out.push(n('substitution.ask', C, v)); break;
    case 'resolve_substitution': out.push(n('substitution.resolved', K, { answer: payload.skipped ? (payload.timeout ? 'timed out — skipped' : 'skipped') : 'approved' })); break;
    case 'submit_receipt':
      if (order.status === 'RECEIPT_APPROVAL') out.push(n('receipt.ask', C, { amount: order.receipt?.amount, estimate: order.estimatedReceipt }));
      else out.push(n('order.on_the_way', C, v));
      break;
    case 'approve_receipt': out.push(n('receipt.approved', K), n('order.on_the_way', C, v)); break;
    case 'reject_receipt': out.push(n('receipt.rejected', K)); break;
    case 'courier_at_dropoff': out.push(n('order.at_door', C, v)); break;
    case 'report_no_show': out.push(n('order.no_show_warning', C, v), { kind: 'ops.no_show', role: 'support', vars: v }); break;
    case 'deliver': out.push(n('order.delivered', C, v), n('trip.completed', K, v)); break;
    case 'resolve_no_show': out.push(order.status === 'DELIVERED' ? n('order.delivered', C, v) : n('order.failed', C, v),
      n('order.no_show_resolved', K, { outcome: order.status === 'DELIVERED' ? 'Marked delivered.' : 'Marked failed.' })); break;
    case 'courier_cancel': out.push(n('order.courier_dropped', C, v)); break;
    case 'admin_reassign': out.push(n('order.reassigned', C, v), n('order.reassigned_away', ctx.previousCourierId, v)); break;
    case 'customer_cancel': if (K) out.push(n('order.canceled_customer', K, { compensation: order.cancel?.courierCompensation ? `You receive ${order.cancel.courierCompensation} EGP compensation.` : 'No charge.' })); break;
    case 'admin_cancel': out.push(n('order.canceled_admin', C, { reason: payload.reason || '' })); if (K) out.push(n('order.canceled_admin', K, { reason: payload.reason || '' })); break;
    default: break;
  }
  return out.filter((x) => x.userId || x.role);
}

/** Account-level notifications (not tied to an order event). */
export const accountNotification = (kind, userId, vars = {}) => n(kind, userId, vars);

/**
 * Time-based work, run every ~30 s by the sweeper.
 * `enteredAt` = when the order entered its current status (ms). Returns system events to apply and reminders to send.
 */
export function dueActions(order, now = Date.now(), rules = DEFAULT_RULES) {
  const age = (now - order.enteredAt) / 1000;
  const acts = [];
  switch (order.status) {
    case 'AWAITING_ACCEPTANCE':
      if (age >= rules.offerTimeoutSec) acts.push({ type: 'event', event: 'offer_expired', actor: 'system' });
      break;
    case 'SUBSTITUTION_PENDING':
      if (age >= rules.substitutionTimeoutSec) acts.push({ type: 'event', event: 'resolve_substitution', actor: 'system', payload: { skipped: true, timeout: true } });
      else if (age >= rules.substitutionTimeoutSec / 2 && !order.remindedAt) acts.push({ type: 'notify', kind: 'substitution.reminder', to: 'customer' });
      break;
    case 'RECEIPT_APPROVAL':
      if (age >= rules.substitutionTimeoutSec / 2 && !order.remindedAt) acts.push({ type: 'notify', kind: 'receipt.ask', to: 'customer' });
      if (age >= rules.substitutionTimeoutSec) acts.push({ type: 'notify', kind: 'ops.stuck_order', role: 'ops', vars: { reason: 'receipt approval pending' } });
      break;
    case 'AT_DROPOFF':
      if (age >= rules.waitFeeAfterMin * 60 && !order.waitNotified) acts.push({ type: 'notify', kind: 'order.waiting_fee', to: 'customer' });
      if (age >= rules.noShowWaitMin * 60 && !order.waitPrompted) acts.push({ type: 'notify', kind: 'order.wait_prompt', to: 'courier' });
      break;
    case 'NO_COURIERS':
      if (age >= 30 * 60) acts.push({ type: 'event', event: 'system_cancel', actor: 'system' });
      break;
    case 'DRAFT':
      if (age >= 24 * 3600) acts.push({ type: 'event', event: 'system_cancel', actor: 'system' });
      break;
    case 'ASSIGNED': case 'AT_SHOP': case 'ON_THE_WAY':
      if (order.courierLastSeenSec > 120) acts.push({ type: 'notify', kind: 'ops.courier_offline', role: 'ops', vars: { minutes: Math.floor(order.courierLastSeenSec / 60) } });
      if (order.courierLastSeenSec > 300) acts.push({ type: 'notify', kind: 'order.reassigned', to: 'customer' });
      break;
    default: break;
  }
  return acts;
}

/** Whether a notification may be skipped given the user's preferences. Action-required and critical are never skippable. */
export function shouldSend(kind, prefs = {}) {
  const c = CATALOG[kind];
  if (!c) return false;
  if (c.action || c.priority === 'critical') return true;
  if (kind === 'chat.message') return prefs.chat !== false;
  if (kind.startsWith('order.') || kind.startsWith('trip.') || kind.startsWith('offer.')) return prefs.orders !== false;
  return true;
}

/** Channels to use now, plus the SMS fallback timer for action-required items. */
export function plan(kind, { hasPushToken = true, hasPhone = true } = {}) {
  const c = CATALOG[kind];
  const channels = c.channels.filter((ch) => (ch === 'push' ? hasPushToken : ch === 'sms' ? false : true));
  const sms = c.channels.includes('sms') || (c.action && c.fallbackAfterSec) ;
  return {
    channels: hasPushToken ? channels : [...channels.filter((x) => x !== 'push'), ...(hasPhone && c.action ? ['sms'] : [])],
    smsFallbackAfterSec: sms && hasPhone && hasPushToken && c.fallbackAfterSec ? c.fallbackAfterSec : null,
    priority: c.priority, ttlSec: c.ttlSec ?? 24 * 3600, collapseKey: c.collapseKey ?? null, sound: c.sound ?? null,
  };
}
