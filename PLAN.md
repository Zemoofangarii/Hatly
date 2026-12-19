# Hatly (هاتلى) — System Plan

Derived from the 32 screens in `screens/`. Three roles: **Customer**, **Courier**, **Admin**.

---

## 1. Product summary

On-demand "buy it and bring it" delivery. A customer names a shop and an item list; a courier (foot / bicycle / motorbike) buys the items with their own cash, delivers, and collects **receipt + delivery fee** from the customer in cash (COD). Hatly takes a 15% commission on the delivery fee.

Currency EGP. Languages EN + AR (RTL). Launch area: Giza & Central Cairo.

## 2. Recommended stack

> **Update:** you chose Supabase. The stack below is superseded for the backend: Postgres + PostGIS (schema, RLS, `apply_order_event`) in `supabase/migrations`, Edge Functions for quotes/matching/notifications, Realtime for tracking, Storage for receipts/IDs, Auth phone OTP. Business rules: `docs/BUSINESS_RULES.md`. Pure logic (pricing, state machine, ledger, notifications): `core/` (tested). Missing-screen prompts: `docs/MISSING_SCREENS_PROMPTS.md`.

| Layer | Choice | Why |
|---|---|---|
| Customer + Courier apps | One Next.js PWA, routes `/c/*` and `/d/*` (or 2 apps in a monorepo) | Screens are mobile web/PWA; shared design system |
| Admin | Next.js desktop app, `/admin/*` | Same Tailwind tokens |
| API | NestJS (or Next route handlers + tRPC if you want fewer moving parts) | Typed, modular |
| DB | PostgreSQL + PostGIS | Distance and nearby-courier queries |
| Realtime | WebSocket (Socket.IO) or Supabase Realtime; Redis for courier locations | Live tracking, offers, chat |
| Maps | Google Maps or Mapbox (routing distance, geocoding) | Fee uses road distance, not straight line |
| Push | Web Push (FCM) | Courier offers, approval requests |
| Files | S3-compatible bucket | Receipt photos, courier ID docs |
| Auth | Phone number + OTP (customers, couriers); email + password + 2FA (admin) | Egypt norm |
| i18n | `next-intl`, Tailwind logical properties (`ms-`, `ps-`, `start-`) | RTL from day one |

Monorepo layout: `apps/web` (customer+courier), `apps/admin`, `apps/api`, `packages/ui`, `packages/pricing` (pure function shared by client preview and server).

## 3. Order lifecycle (state machine)

Drawn from customer screens 04–20 and courier screens.

```
DRAFT → QUOTED → MATCHING → AWAITING_ACCEPTANCE → ASSIGNED
      → AT_SHOP (buying) → [SUBSTITUTION_PENDING ↔ AT_SHOP]
      → PICKED_UP / ON_THE_WAY → DELIVERED → SETTLED

Side exits: CANCELED (customer, before PICKED_UP), NO_COURIERS (matching timeout),
            REASSIGNING (courier dropped / lost connection) → MATCHING
```

Rules to enforce server-side:
- Transitions are only valid from specific states, by specific roles. Every transition is written to an `order_events` table (audit + timeline UI).
- Cancel is free before `AT_SHOP`; after the courier has bought items, customer pays receipt + a cancel fee (screen 15 "review" step must show this).
- Quote can change between selection and acceptance (screen 10). The customer must explicitly accept the new fee; the server must never silently charge a different fee.
- Substitution (screen 12): courier proposes → customer approves/skips with a timeout (suggest 3 min, then courier may skip item).

## 4. Pricing & eligibility (from the admin rules screen)

Admin-configurable, versioned, published atomically ("Publish Rules").

```
fee = base_fee
    + distance_km * price_per_km
    + weight_surcharge[tier]
    + vehicle_tier_adjustment[vehicle]
```

Defaults on the screen: base 20, 8 EGP/km, surcharges 0 / 8 / 18 / 32 (light / medium / heavy / extra heavy), bicycle +0, motorbike +4.
Check: 2.4 km, medium, bicycle → 20 + 19.2 + 8 = 47.2 → **47** (screen shows 47). Rounding rule: round to nearest EGP; confirm this.

Split: courier payout 85%, commission 15% of the delivery fee only (not the item receipt).

Eligibility (max distance / max weight): foot 1.5 km / 3 kg, bicycle 5 km / 8 kg, motorbike 25 km / 30 kg. A vehicle is eligible if the order is within **both** limits; if none qualify → "no eligible vehicle" screen (05). Note weight tier "Extra Heavy 15kg+" exceeds the motorbike's 30 kg only above 30 kg — define a hard cap for orders.

Implementation: store `pricing_rule_sets` (JSON, `version`, `effective_from`, `published_by`). Each order stores the rule-set version and the exact quote it was given, so later rule changes never alter past orders.

## 5. Matching

Screens show the **customer choosing from eligible couriers** (07), then waiting for acceptance (08). The courier app also has an open **feed** with Accept/Skip. Pick one model before building — recommendation:

- **Hybrid:** system ranks eligible online couriers (vehicle fits, within radius, rating, ETA to shop) and sends the offer to the customer's chosen courier. Courier has 30–45 s to accept. On decline/timeout → next courier or back to the customer (screen 10/09). The feed shows only offers addressed to that courier, plus optionally a broadcast pool if no one accepts.

Data needed: courier `online` flag, vehicle, last location (Redis, TTL ~30 s), active order count (limit 1 at launch).

## 6. Money flow (cash)

1. Courier pays the shop `receipt_amount` from their own cash.
2. Courier enters the actual receipt in the app (+ optional photo). Customer sees it.
3. Customer pays courier `receipt_amount + delivery_fee` in cash.
4. Courier keeps 85% of the fee; the 15% commission is owed to Hatly. The `courier_ledger` tracks **cash in hand** and **commission owed**; admin "Settle Balance" zeros it after the courier hands over cash.

Ledger rules: append-only entries (`ORDER_FEE`, `COMMISSION`, `SETTLEMENT`, `ADJUSTMENT`); balances are derived, never edited. Risk to design for: receipt inflation by couriers → cap on `actual_receipt` vs customer's estimate (e.g. flag if >25% above), photo required above a threshold, customer confirmation in the delivered screen (18).

Admin finance screen = aggregates over this ledger (weekly fees, commission, payouts, pending COD, per-zone).

## 7. Data model (core tables)

- `users` (id, role, phone, name, locale, status)
- `customers`, `addresses` (label, lat/lng, GPS vs manual — screen 03/saved addresses)
- `couriers` (user_id, vehicle_type, verification_status `pending_id|active|suspended`, rating_avg, online, id_doc_urls)
- `courier_locations` (Redis; history optional in PG)
- `orders` (customer_id, courier_id, status, pickup_label/lat/lng, dropoff_*, weight_tier, distance_km, vehicle, quote_fee, final_fee, est_items_total, actual_receipt, receipt_photo_url, pricing_version, zone_id, payment = cash)
- `order_items` (name, qty, est_price, status `pending|bought|skipped|substituted`, substitute_of)
- `order_offers` (order_id, courier_id, status `sent|accepted|declined|expired`, quoted_fee)
- `order_events` (order_id, type, actor, payload, at)
- `messages` (order_id, sender, body) — chat; calls via masked number provider later
- `ratings` (order_id, from, to, stars, comment)
- `issues` (order_id, type, status) — screen 20 "report an issue"
- `pricing_rule_sets`, `zones` (polygon), `courier_ledger`, `settlements`
- `admin_users`, `audit_log`

## 8. API surface (by screen)

**Customer**
- `POST /auth/otp`, `POST /auth/verify`
- `GET/POST /addresses`
- `POST /quotes` (pickup, dropoff, weight tier → distance, eligible vehicles, fees per vehicle)
- `POST /orders` (from quote id), `GET /orders/:id`, `GET /orders` (history)
- `GET /orders/:id/couriers`, `POST /orders/:id/select-courier`, `POST /orders/:id/accept-new-quote`
- `POST /orders/:id/substitutions/:itemId/(approve|skip)`
- `POST /orders/:id/cancel` (+ `GET /orders/:id/cancel-preview` for the review screen)
- `POST /orders/:id/rating`, `POST /orders/:id/issues`
- WS: `order:{id}` status, courier position, messages

**Courier**
- `PATCH /courier/status` (online/offline), `PUT /courier/vehicle`, `POST /courier/location`
- `GET /courier/offers`, `POST /offers/:id/(accept|skip)`
- `POST /orders/:id/(arrived|picked-up|delivered)`, `POST /orders/:id/receipt` (amount + photo)
- `POST /orders/:id/substitutions`
- `GET /courier/earnings?range=`, `GET /courier/trips`

**Admin**
- `GET /admin/overview` (KPIs), WS live map feed
- `GET /admin/orders`, `GET/PATCH /admin/couriers` (+ approve, suspend, settle)
- `GET/PUT /admin/pricing` (draft), `POST /admin/pricing/publish`, `POST /admin/pricing/simulate`
- `GET /admin/reports/finance`, `GET /admin/customers`, `POST /admin/orders/:id/(reassign|cancel)`

## 9. Gaps found in the screens

Screens covered well: customer flow end-to-end incl. edge cases (no couriers, quote change, substitution, connection lost, cancel, help). Missing or thin:

1. **Auth / onboarding** — no login, OTP, or customer signup screens. Courier signup + ID upload + vehicle selection also absent (admin has "Pending ID" status, so the flow must exist).
2. **Courier edge cases** — decline reasons, item out of stock (propose substitution), customer unreachable, cancel mid-order, offline/connection lost.
3. **Admin: Live Orders Map, Customers, Settings** appear in the sidebar; no full screens for order detail, manual reassign/cancel, issue/refund handling (customer screen 20 feeds into this), or admin user roles.
4. **Courier cash settlement UI** on the courier side (what they owe, how/when to hand over).
5. **Notifications** (push/SMS) — never specified.
6. **Ratings** — shown on screens, but no rate-courier step after delivery.
7. **Promo / wallet / online payment** — all cash only. Fine for MVP; decide consciously.
8. **Pricing screen** — no "draft vs published", history, or per-zone override.

## 10. Build phases

1. **Foundation (wk 1–2):** monorepo, design tokens, i18n/RTL, auth (OTP), DB schema, `packages/pricing` with tests against the screen examples.
2. **Customer ordering (wk 3–4):** addresses, quote, create order, matching UI with mocked couriers.
3. **Courier app + realtime (wk 4–6):** online toggle, location stream, offers, execution flow, receipt entry.
4. **Full loop (wk 6–7):** tracking map, substitution, cancel, reassign, delivered + cash receipt, chat.
5. **Admin (wk 7–9):** overview + live map, courier approval/settlement, pricing engine + simulator, finance report.
6. **Hardening (wk 9–10):** ledger reconciliation tests, fraud flags, load test matching, push notifications, pilot in one zone.

Rough size: a small team (1–2 devs) ~10 weeks for MVP; a solo dev closer to 14–16.

## 11. Decisions I need from you

1. **Matching model:** customer picks courier (as screens show), system auto-assigns, or hybrid (recommended above)?
2. **Cancel fee** after courier has bought items — who bears the cost?
3. **Commission collection:** couriers hand cash to Hatly periodically (current screens), or deduct from a prepaid courier wallet?
4. **Order value cap** — max cash a courier may front (limits courier risk).
5. **Distance fee:** flat per km (screens) or tiered? Rounding rule?
6. **Maps provider** and budget (Google Maps cost matters at scale).
7. Is one PWA for customer + courier OK, or do you want separate apps/store listings later?
8. Who verifies courier IDs, and what documents are required?
