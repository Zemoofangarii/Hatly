# Hatly — Prompts for every missing screen

Paste **the Design System block first** in each tool session, then the screen prompts. Numbers match the revised rules in `BUSINESS_RULES.md`. Every screen needs an **EN and an AR (RTL)** version; add this line to every prompt:

> Also produce the Arabic RTL version (Cairo font, mirrored layout, Western digits 0–9, "EGP" as "ج.م").

## Design System block (paste first)

```
Hatly (هاتلى) design system. Emerald #10B981 primary (dark #065F46 for buttons/text on light), Amber #F59E0B accent,
background #F9FAFB, cards #FFFFFF with 1px #E5E7EB border and rounded-2xl, slate text #0F172A / #475569.
Danger #A32A2A (cancel/destructive), warning pale amber #FEF3C7 with #92400E text.
Font Inter (EN) / Cairo (AR). Mobile 390px wide, sticky bottom action area with one primary + one secondary button.
Step label above the title in small caps green ("04 / ORDER #HTL-8492"), status pill in the top-right of the header.
Minimum text 13px, minimum tap target 44px, contrast AA. Use the word "courier" (never "driver").
Show realistic Egyptian data (Dokki, Mohandessin, Zamalek, EGP).
```

---

## A. Corrections to existing screens (regenerate)

1. **Customer screens (named set):** change the delivery fee to **47 EGP**, cash due **287**, the word "driver" → "courier"; remove the On-Foot courier from the 2.4 km / medium list; show distance line as "Distance · 2.4 km × 8 EGP/km = 19.20".
2. **Create Order (04):** replace the free-text "What should we buy?" with a **structured list** — rows with item name, quantity stepper, optional note, and an "Exact match only" toggle; "Add item" button; below, a switch "Allow substitutions if something is out of stock". Add a "Delivery note" field (prefilled from the address), and "I'll pay with a note of ___ EGP" (optional). For Heavy / Extra-heavy tiers show a **kg slider (5–30 kg)** with the helper "Used to choose the right vehicle".
3. **Courier Radar:** header segmented control **[Requests for me | Open pool]**; each "request for me" card shows a **45 s countdown ring** and Accept/Decline; the pool card keeps Accept/Skip. Payout shows **courier payout (40 EGP)**, not the customer fee, plus a small "+4 EGP far pickup bonus" chip when applicable. Hide orders the courier's vehicle can't carry.
4. **Courier Active Order:** show **Payout** (not fee). Disable the receipt field until "Arrived at Shop". Item rows get a "⋯" menu: *Mark unavailable / Propose replacement*. Add a header overflow menu: *Can't continue*, *Shop closed*, *Customer unreachable*, *Report a problem*.
5. **Courier Earnings:** header "Net earnings 571 EGP · 14 trips"; cards: **Owed to Hatly 101 EGP** (amber, button "How to pay") and **Cash collected 3,180 EGP (for information)**; add a Weekly tab with a bar chart.
6. **Admin Overview:** rename "Today's Revenue" → **"Order value"** with sub-line "Hatly revenue 480 EGP"; table shows only **active** orders (hide Delivered) and rows are clickable; add status badges for every status (Assigned, Buying, Waiting for customer, On the way, At door, Reassigning, Issue).
7. **Admin Pricing:** add vehicle-tier fee inputs (Foot +0, Bicycle +0, Motorbike +4), commission % (15), min courier payout (25), pickup bonus (+2/km after 1.5 km), cancel fee at shop (10), no-show fee (15), receipt tolerance (25% / 30 EGP), photo threshold (300), max estimated items (1,500), offer timeout (45 s), debt limit (500). Add Draft / Published tabs, a "Changes since last publish" diff panel and "Version history".
8. **Admin Couriers:** add filters (status, vehicle), column **Owed to Hatly** (replaces Cash-in-hand), **Reject** next to **Approve** for Pending ID, sort/pagination, and a red "Blocked: settle balance" tag when owed ≥ 500.

---

## B. Customer app — new screens

**C1. Welcome & Language** — Splash with Hatly logo, EN/عربي toggle, tagline, buttons "Continue with phone number" and "I'm a courier".

**C2. Phone Number + OTP** — Step 1: Egyptian phone input (+20) with flag, consent line linking Terms & Privacy. Step 2: 6-digit OTP boxes with 30 s resend countdown, "Wrong number?" link; error state "Code expired"; locked state after 5 attempts ("Try again in 10 min").

**C3. Profile Setup** — Name, optional email, default language; first address prompt ("Set your home location") with GPS button and map-pin.

**C4. Add / Edit Address** — Full-screen map with draggable pin, search bar, fields: label (Home/Work/Other), building, floor, apartment, landmark, delivery note, phone for courier (masked), "Set as default"; validation "This area isn't served yet" state.

**C5. Choose Shop** — Search field + category chips; results list with distance and "Open now / Closed" tags; "Pin a shop on the map" and "Type the shop name" options; empty state "No shops found — pin it on the map".

**C6. Order Review (before requesting courier)** — Summary card (pickup, drop-off, items list with quantities, substitution setting), fee breakdown, **cash due now = items + delivery**, prohibited-items notice link, quote timer "Price valid for 4:32", button "Find couriers".

**C7. Matching — Offer Expired / Declined** — "Karim didn't respond" with remaining eligible couriers and a **"Send to all eligible couriers"** button; shows how many offers were tried (1 of 3).

**C8. Courier Chat** — Order header chip, message bubbles, quick replies (EN/AR: "I'm downstairs", "Please call me", "Leave at door"), photo attach, order-closed read-only state.

**C9. Call Courier Sheet** — Bottom sheet "Calling through Hatly — your number stays private", Call / Cancel.

**C10. Tracking — Shop Closed** — "Seoudi Market is closed" with options: *Choose another shop* (keeps list), *Cancel — no charge*. Shows courier compensation is covered by Hatly.

**C11. Tracking — Receipt Needs Approval** — Estimated 240 vs courier receipt 320, receipt photo preview (tap to zoom), itemised difference, buttons *Approve 320 EGP* / *Ask courier to check* / *Cancel*, 3:00 countdown.

**C12. Tracking — Item Out of Stock (with timer)** — extend screen 12 with a countdown "Skipping automatically in 2:40", and a *Skip all unavailable items* option. Add the "exact match only" variant (only Skip is allowed).

**C13. Tracking — Courier at Door / Waiting** — "Karim is at your door", big **Call Karim** button, wait timer; after 5 min a notice "A 5 EGP waiting fee starts"; after 10 min "Karim may report you as unreachable".

**C14. Cancel After Arrival at Shop** — extend screen 15: *Karim already arrived at the shop. Cancelling now costs 10 EGP* (paid to the courier, added to your next order). Buttons *Keep order* / *Cancel and pay 10 EGP*.

**C15. Cancel Blocked (items purchased)** — "Karim has already bought your items. You can't cancel in the app." with *Contact support* and *Keep my order*.

**C16. Rate the Delivery** — Courier avatar, 5 stars, tag chips (On time, Polite, Careful with items, Good communication / Late, Wrong item, Rude), optional comment, **optional tip** chips (5 / 10 / 20 EGP / none, "100% goes to the courier"), Submit.

**C17. Support Hub** — Active tickets, FAQ list, "Report an issue with an order", WhatsApp/phone contact; ticket detail with status timeline (Open → In review → Resolved), admin replies, resolution note and any refund amount.

**C18. Report an Issue — extra states** — extend screen 20: photo upload (up to 3), order summary, confirmation screen "Report sent · ticket #1042 · we'll reply within 24 h".

**C19. Profile & Settings** — Name, phone, language, saved addresses, notifications toggles, privacy, terms, delete account, log out.

**C20. Notifications Center** — List grouped by Today/Earlier, unread dot, tap opens the right order state.

**C21. Not Serviceable States (set of 3)** — *Too far* (>25 km, "Choose a closer shop"), *Outside our area* (map with service zones, "Notify me"), *Too many items* (>1,500 EGP, "Split your order").

**C22. Permission Prompts (set)** — Location (precise vs approximate; fallback to saved address, matches screen 03) and notifications ("We'll tell you when your courier needs your approval").

**C23. Restricted Items Notice** — Bottom sheet listing what couriers can't buy (prescription-only medicine, alcohol, tobacco, cash/gift cards, illegal items) and what happens (order canceled free).

**C24. Maintenance / No Internet (global)** — offline banner, retry; "Updates paused" variants for tracking and for create-order.

---

## C. Courier app — new screens

**D1. Welcome & Sign Up** — "Earn with Hatly", phone + OTP (same as C2), then choose **vehicle**: On Foot / Bicycle / Motorbike cards showing limits (1.5 km·3 kg / 5 km·8 kg / 25 km·30 kg).

**D2. Documents Upload** — Steps with progress: National ID (front, back), selfie holding ID, vehicle license (motorbike only), emergency contact; each card has camera/gallery, retake, quality hint ("Make sure all text is readable"), consent text.

**D3. Application Status** — Three states: *Pending review* ("Usually within 24 h"), *Rejected* (reason from admin + *Re-upload* button), *Suspended* (reason, owed amount, *Contact support*). Approved → "You're ready" with *Go online*.

**D4. Online/Offline Home** — Radar header with toggle; offline state shows "You're offline — go online to get orders", today's summary; **blocked state**: "Settle your 520 EGP balance to receive orders" with *How to pay*; **GPS off** state with fix-it button.

**D5. Offer Popup (full-screen takeover)** — Big countdown ring (45 s), shop → area, distance, weight badge, **payout 40 EGP** (+4 EGP far-pickup bonus), ETA to shop, Accept (primary) / Decline (secondary with reason sheet: Too far / Vehicle issue / Taking a break); expired state "Offer expired".

**D6. Heading to Shop (Active, state 1)** — Map route courier → shop, shop name & phone (if available), items list preview, **"I've arrived"** CTA, overflow: *Shop closed*, *Can't continue*, *Report a problem*.

**D7. Shopping (state 2)** — Checklist per item with: ✓ bought (enter price optional), ⋯ *Unavailable → Propose replacement / Skip*; exact-match items flagged lock icon; running subtotal; CTA **"Enter receipt"** enabled when all items are resolved.

**D8. Propose Replacement** — Item requested, text field + price difference, optional photo, "Customer has 3 min to answer"; waiting state with countdown; result states *Approved*, *Skipped*, *No answer — item skipped*.

**D9. Enter Receipt** — Amount field (numeric pad), photo capture (required when ≥ 300 EGP or above the estimate — show why), comparison with estimate; if over tolerance: banner "Customer must approve the extra 80 EGP" and **waiting for approval** state with countdown and *Call customer* / *Cancel without penalty* after 3 min.

**D10. On the Way (state 3)** — Route to customer, address + building notes + delivery note, "Collect 282 EGP" card (receipt + fee, +tip if given), **"I've arrived"** CTA, call/chat buttons.

**D11. At Customer's Door (state 4)** — Wait timer, *Call* (shows attempts counter 0/2), *Message*, after 5 min "Waiting fee 5 EGP applies", after 10 min + 2 calls **"Report customer unreachable"**; main CTA **"Handed over — collect 282 EGP"**.

**D12. Collect Cash & Deliver** — Amount to collect, "Customer paid with" (exact / more → change calc), customer tip entry, confirm **Delivered**; success screen with payout earned (40 EGP), today's total, rating prompt for the customer, **Next order**.

**D13. Can't Continue / Cancel (sheet + confirm)** — Reasons list (Vehicle problem, Accident/Unsafe, Shop closed*, Customer unreachable*, Personal emergency, Other + text). Shows consequences: "Cancels count toward your account (2 of 3 this week)". Variant **after purchase**: "You already bought items — contact support" with call button and no cancel. (*these reasons skip the strike.)

**D14. Shop Closed Report** — Photo of the shop front (optional), confirm; waiting for customer decision state; result *Customer chose another shop* (new route) / *Order canceled — you receive 10 EGP*.

**D15. Order Canceled / Reassigned (inbound)** — "The customer canceled" (with compensation if any) or "Admin reassigned this order"; return to radar.

**D16. Chat** — Same as C8, with quick replies for couriers ("I'm outside", "Which building?").

**D17. Connection Lost / Offline** — Banner on active order, local cache of steps, queued actions ("Will send when online"), Retry.

**D18. Balance & Settlement** — **Owed to Hatly** (big), progress bar toward 500 EGP limit, list of commissions per trip, settlements history, *How to pay* (cash to office / InstaPay / wallet number) with pending confirmation state, **Blocked** variant.

**D19. Earnings — Weekly** — Bar chart per day, totals (net earnings, trips, rating, online hours, tips), list grouped by day.

**D20. Trip Detail** — Shop, customer area (no number), distance, weight, fee, payout, commission, bonus, tip, receipt photo, timeline, *Report a problem with this trip*.

**D21. Profile** — Photo, name, vehicle (request change → documents), rating breakdown, strikes status, documents expiry, language, support, log out.

**D22. Support & SOS** — SOS button on Active order (long-press 2 s → confirms, sends location to admin), chat with support, FAQ.

**D23. Notifications & Tips** — Offers, approvals, balance reminders; first-run tutorial (3 cards).

---

## D. Admin dashboard — new screens (1440 px, same sidebar)

**A1. Admin Login** — Email + password, 2FA code step, error and locked states, language toggle.

**A2. Orders List** — Tabs *Active / Needs attention / Completed / Canceled / All*; filters (date, status, zone, vehicle, courier, customer), search by ID/phone/shop; columns: ID, created, customer, shop → area, courier, vehicle, fee, status, age/ETA, flags (⚠ late, ⚠ receipt, ⚠ issue); bulk export CSV; row click → A3.

**A3. Order Detail** — Left: timeline of every event with actor and time; centre: items (bought/skipped/substituted), receipt photo, map with route and courier trail, cash breakdown (receipt, fee, extra fees, tip, courier payout, commission); right: customer and courier cards (masked phones, "Call via Hatly"), chat transcript, **actions**: Reassign courier, Cancel order (reason required), Approve receipt, Contact customer, Add note, Open issue. Danger actions in a separate section with confirmation modal.

**A4. Live Orders Map (full page)** — Full-screen map with courier markers by vehicle and status colour, order pins, side list of orders needing attention, filters (zone/vehicle/status), click courier → mini-profile with *Call*, *Reassign*; heatmap toggle for unmet demand; stuck-order alerts (no accept in 2 min, courier offline during order).

**A5. Courier Profile** — Header (photo, status, rating, trips), tabs: *Overview* (KPIs, cancel strikes, acceptance rate), *Documents* (viewer with zoom, approve/reject each with reason), *Trips*, *Ledger* (commission, settlements, credits, running balance), *Activity log*. Actions: Approve, Reject (reason required), Suspend (reason, duration), Reinstate, Settle balance, Adjust balance, Block offers.

**A6. Settle Balance (modal)** — Courier, owed amount, input amount (partial allowed, can't exceed), method (Cash / InstaPay / Wallet), reference number, note, preview "New balance 0 EGP", confirm; success toast with receipt PDF. Error: "Amount exceeds balance".

**A7. Pending Approvals Queue** — Couriers awaiting review sorted by waiting time, quick document preview, approve/reject inline.

**A8. Issues / Support Queue** — Kanban or table: Open / In review / Resolved; issue type, order, reporter, age, SLA badge; **Issue Detail**: reporter's text and photos, order timeline, receipt, chat; actions: *Refund (amount, who bears it: Hatly / courier clawback)*, *Warn courier*, *Reject with reason*, *Message customer*, *Resolve*.

**A9. Customers** — Table (name, phone, orders, cancel rate, issues, total spent, status), profile page with order history, addresses, blocks, notes; actions Block/Unblock, Waive fee, Add note.

**A10. Zones & Service Area** — Map editor to draw polygons, name EN/AR, active toggle, per-zone overrides (pricing, radius, hours), coverage preview and demand/unmet-demand stats.

**A11. Pricing — Draft & History** — extends the rules screen: Draft banner, diff view, "Publish" confirmation with impact estimate (avg fee change on last 7 days of orders), version history with restore, per-zone override tabs.

**A12. Finance — Settlements & Statements** — Courier balances table (owed, last settlement, days overdue), settlement history, per-courier statement export (CSV/PDF), weekly commission and subsidy report, **Hatly revenue = commission − subsidies**, refunds issued, date-range picker, cancellation-fee income.

**A13. Settings** — Tabs: *General* (support phone/WhatsApp, hours), *Dispatch* (offer timeout, radius, max sequential offers, strikes policy), *Notifications* (templates EN/AR), *Restricted items*, *Admins & roles* (invite, role selector super/ops/finance/support, disable), *Audit log* (who changed what, filter by actor/action).

**A14. System Alerts Center** — Stuck orders, courier offline during order, spike in no-courier events, debt-limit hits, failed pushes; acknowledge/assign.

---

## E. Cross-cutting states (generate for each app)

- Loading skeletons for lists/maps; empty states (no orders, no earnings yet, no issues); generic error with retry; session expired; app update required; no-internet banner.
- Confirmation dialogs for destructive actions use red primary and plain-language consequence text.

---

## F. Notification screens (all apps)

**N1. Notification Permission Primer (customer + courier)** — Before the browser prompt: bell illustration, "Turn on notifications so you don't miss: courier updates / approvals that need your answer" (courier: "new order requests"). Buttons *Turn on* / *Not now*. Denied state with steps to re-enable in browser settings; PWA "Add to Home Screen" hint for iPhone.

**N2. Notification Settings** — Toggles: *Order updates*, *Chat messages*, *Offers & news* (off by default). A locked row "Approvals & urgent alerts — always on" with a short reason. Courier extra: *Sound for new requests* (picker) and "Test notification" button. Admin: per-role alert subscriptions (Ops / Support / Finance), SOS always on.

**N3. In-App Notification Banner (foreground)** — Top toast over any screen: icon, title, one line, tap to open the order; **action-required** variant is amber with buttons (e.g. *Approve 320 EGP* / *Review*); courier **offer** variant is a full-width card with a 45 s ring and Accept/Decline.

**N4. Notification Center (extends C20 / D23)** — Tabs *All / Needs action*; action-required items pinned at top with a red dot and a countdown ("2:10 left"); items that expired show "Expired — skipped automatically"; swipe to mark read; empty state.

**N5. Action Landing States** — Tapping a push must land on the right screen: substitution (C12), receipt approval (C11), shop closed (C10), at-door (C13), offer popup (D5), balance blocked (D18). Show an "Expired" screen if the user opens it late ("Karim already skipped this item — nothing to do").

**N6. Admin Alerts Panel** — Bell in the header with grouped alerts (SOS in red at top, stuck orders, unreachable customers, courier offline on active order, no-courier spikes, new issues, new couriers), acknowledge/assign, sound toggle; matches A14.

**N7. SMS Templates (design as text cards)** — EN/AR, ≤ 160 chars, brand prefix "Hatly:", e.g. "Hatly: Karim is at your door. Cash due 282 EGP." Show for: at-door, waiting fee, no-show warning, courier approved/rejected/suspended, debt blocked.
