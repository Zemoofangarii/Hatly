export type Role = 'customer' | 'courier' | 'admin';
export type AdminRole = 'super' | 'ops' | 'finance' | 'support';
export type Vehicle = 'foot' | 'bicycle' | 'motorbike';
export type Tier = 'light' | 'medium' | 'heavy' | 'xheavy';
export type Status =
  | 'DRAFT' | 'MATCHING' | 'AWAITING_ACCEPTANCE' | 'NO_COURIERS' | 'ASSIGNED' | 'AT_SHOP' | 'SUBSTITUTION_PENDING'
  | 'SHOP_CLOSED_PENDING' | 'RECEIPT_APPROVAL' | 'ON_THE_WAY' | 'AT_DROPOFF' | 'NO_SHOW_REVIEW' | 'REASSIGNING'
  | 'DELIVERED' | 'CANCELED' | 'FAILED';

export interface Profile { id: string; role: Role; admin_role: AdminRole | null; full_name: string | null; phone: string | null; locale: 'ar' | 'en'; blocked: boolean }
export interface Order {
  id: string; code: string; customer_id: string; courier_id: string | null; status: Status;
  pickup_label: string; dropoff_label: string; delivery_note: string | null; distance_km: number; tier: Tier; weight_kg: number | null;
  allow_substitutions: boolean; vehicle: Vehicle | null; quote_fee: number | null; quote_expires_at: string | null;
  delivery_fee: number | null; courier_payout: number | null; commission: number | null; platform_subsidy: number;
  estimated_receipt: number; receipt_amount: number | null; receipt_photo_path: string | null; extra_fees: number; tip: number;
  cancel_fee: number; cancel_by: string | null; created_at: string; updated_at: string; delivered_at: string | null;
  pickup_lat?: number; pickup_lng?: number; dropoff_lat?: number; dropoff_lng?: number;
}
export interface OrderItem {
  id: string; order_id: string; position: number; name: string; qty: number; note: string | null; must_match: boolean;
  est_price: number | null; status: 'pending' | 'bought' | 'skipped' | 'substituted'; actual_price: number | null;
  substitute_name: string | null; substitute_price_delta: number | null; substitution_response: string | null;
}
export interface Offer { id: string; order_id: string; courier_id: string; vehicle: Vehicle; quoted_fee: number; eta_min: number | null; bonus: number; is_pool: boolean; status: string; expires_at: string }
export interface CourierCandidate { courier_id: string; name: string; vehicle: Vehicle; rating: number | null; fee: number; eta_min: number; pickup_km: number; bonus: number; cash_due: number }
export interface QuoteOption { vehicle: Vehicle; total: number; cashDue: number; lines: { base: number; distance: number; weight: number; vehicle: number } }
export interface Quote { recommended: Vehicle; options: QuoteOption[]; distanceKm: number; weightKg: number; expiresAt: number }
export interface Notification { id: number; kind: string; title: string; body: string; priority: string; action_required: boolean; order_id: string | null; data: Record<string, unknown>; read_at: string | null; acked_at: string | null; created_at: string }
