# Hatly — Screen Review

Scope: all 32 PNGs in `screens/` (12 "named" screens + 20 numbered `Hatly Customer 01–20`).
Severity: **P0** = blocks building / breaks money logic, **P1** = missing flow users will hit, **P2** = polish.

---

## 0. Two design generations are mixed

The named files (`Customer_ …`, `Courier_ …`, `Admin_ …`) and the numbered `Hatly Customer 01–20` files disagree. The numbered set is clearly newer (more careful copy, edge cases). Decide which wins, then regenerate the rest to match.

| Item | Named set | Numbered set |
|---|---|---|
| Delivery fee, 2.4 km / medium / bicycle | **48** EGP | **47** EGP (matches admin simulator) |
| Distance line | "Shop → You Distance: 40 EGP" (no base fee shown) | Base 20 + 19.20 + 8 + 0 → **47** (rounded) |
| Cash due estimate | 288 | 287 |
| Cash due on delivery | 283 (235 + 48) | 282 (235 + 47) |
| Word for courier | "driver" ("What should the driver buy?", "Due to Driver") | "courier" |
| Matching | Bottom sheet over map, auto-sorted, includes On Foot | Separate steps, only eligible vehicles |

**Action:** treat numbered set as truth; fix the named set (or drop the duplicates). Pick one word — "courier" — everywhere (the Arabic copy needs the same decision: مندوب / سائق / كابتن).

---

## 1. Money & logic inconsistencies (P0)

1. **Courier payout shows the full fee, not 85%.** Radar "Est. payout 44" = customer fee for #HTL-8495 in admin; active order "Payout: 48" = customer fee; earnings list "+48". Pricing screen says courier gets 85% (40 of 47).
2. **Earnings math doesn't reconcile.** "Net 420 EGP, 14 trips" but "Commission owed 126" = 15% of 840 gross. 840 × 85% = 714, not 420. Pick one set of numbers.
3. **What does "Settle Balance" settle?** Courier "cash in hand" = 1,680 (all COD collected, which includes shop receipts the courier fronted). But the courier only owes Hatly the **commission (126)**. Admin finance "Pending COD Settlement 5,280" = sum of all cash-in-hand (1680+2140+540+920), implying couriers hand over everything. Decide:
   - (a) Courier keeps cash, pays only commission → "cash in hand" should be a separate figure from "owed to Hatly", or
   - (b) Courier hands in all cash and Hatly reimburses receipts + payout → needs a payout flow.
   The ledger and every finance screen depends on this.
4. **Fee rounding.** 20 + 19.2 + 8 = 47.2 → 47. Named screen shows distance as "40 EGP" (should be 19.20). Define the rounding rule (nearest EGP? up to 0.5?) and apply to the quote only, once.
5. **Foot courier shown for an ineligible order.** Named "Available Couriers" lists Youssef (On Foot, 44 EGP) for 2.4 km / medium. Admin rules: foot max 1.5 km and 3 kg. The numbered set correctly excludes him. Also On Foot is cheaper (44) but the rules screen has no foot tier adjustment.
6. **Weight tier vs vehicle max weight is ambiguous.** Tiers are Light <2, Medium 2–5, Heavy 5–15, XL 15+. Foot max 3 kg, bicycle max 8 kg. A "Medium" order (up to 5 kg) can exceed foot's 3 kg; "Heavy" (5–15) straddles bicycle's 8. Rule needed: compare against the tier's **upper bound** (conservative) or ask for a numeric estimate. Screen 05 says "34 kg" but **no screen lets the customer enter kg** — only the 4 tier tiles. Where does 34 come from?
7. **Mock admin rows don't follow the formula.** #8498 (0.9 km, light, foot) = 38 EGP; formula gives ~27. #8489 (4.1 km, XL, motorbike) = 84; formula gives ~89. Fine as mock data, but don't build tests from these.
8. **Pickup leg is unpaid/unpriced.** Fee uses shop → customer distance only. A courier 4 min away vs 15 min away earns the same. Consider a minimum payout / deadhead bonus.
9. **Order value cap & cash risk.** Courier fronts the receipt. No max estimated receipt, no handling when actual receipt ≫ estimate (240 est vs 235 actual is fine; 600 is not). Need "customer must approve if > X%".
10. **Quote vs courier tier.** Screen 10 handles "+4 EGP motorbike difference", but the rules screen has **no inputs for vehicle tier adjustments** (the simulator uses them: "Bicycle +0 EGP"). Add them, plus commission %, cancel fee, search radius and offer timeout.

---

## 2. Matching model conflict (P0)

- Customer screens: **customer picks a courier** → courier must accept (07, 08).
- Courier radar: **open feed** of orders any courier can "Accept".
- Both can't be true. If customer-picks, the radar should show **requests addressed to me** with a countdown, not "Nearby requests / Skip". If feed, customer screens 07/08 change.
- Missing in either case: **offer countdown timer** (courier and customer), what happens on expiry (screen 09 is "no couriers"; nothing for "Karim didn't answer — pick another"), "Stop searching" (06) vs "Withdraw request" (08) semantics.
- Radar shows a **Bicycle** courier a "Heavy · Motorbike" order (#8501). It should be filtered out by eligibility.

---

## 3. Missing flows by role

### Customer
| # | Missing | Sev |
|---|---|---|
| 1 | Sign-up / login / OTP / profile | P0 |
| 2 | **Structured item list.** Order form is one free-text blob, but substitution (12) works per item and the courier checklist is per item. Need item rows (name, qty, notes) + "allow substitutions?" toggle | P0 |
| 3 | Shop selection: "change pin" exists, but no shop search, no category result list, no "shop closed" case. Category chips go nowhere | P1 |
| 4 | Add / edit address (map pin, building, floor, phone). "+ Add new" and "Enter a new address" lead nowhere | P1 |
| 5 | Order review/confirm step with total cash due before sending request (today it's on the courier-select screen only) | P1 |
| 6 | Chat with courier screen; call (masked number) | P1 |
| 7 | Rating screen (18 links to it) | P1 |
| 8 | Cancel **after purchase**: 15 says "contact support" — no support entry/chat/ticket screen | P1 |
| 9 | Acceptance timeout & substitution approval timeout (12 has no countdown, no "customer unreachable" fallback) | P1 |
| 10 | Delivery note (exists on 03) not carried to order form or courier screen | P2 |
| 11 | "Pay with a bigger note / need change" | P2 |
| 12 | Issue report confirmation + ticket status (20 ends at "Send report") | P1 |
| 13 | Notifications (push) & permission prompt; settings, language switch beyond home | P2 |
| 14 | Delivered state also needs "courier unreachable at door" counterpart | P2 |
| 15 | Prohibited/regulated items policy (prescription medicine, tobacco, alcohol, raw meat on bicycle/foot) shown at order time | P1 |

### Courier — largest gap
Only **3 screens** (radar, active order, earnings) for an app that runs the business.

| # | Missing | Sev |
|---|---|---|
| 1 | Sign-up, ID upload, vehicle choice, "pending approval" and "suspended" states (admin has Pending ID / Suspended) | P0 |
| 2 | **Courier cancel / can't continue** — customer screen 17 ("Your courier couldn't continue") has no source on the courier side: reasons (vehicle broke, shop closed, customer unreachable), penalties, handing over any bought items | P0 |
| 3 | Active order CTA states 2 and 3 ("Picked Up Items", "Delivered") — only the first is shown | P0 |
| 4 | **Item unavailable / propose substitution** UI (checklist only has tick boxes) | P0 |
| 5 | Receipt rules: required photo above a threshold, warning when over customer's estimate, "waiting for customer approval" state | P1 |
| 6 | Handoff screen: cash to collect, change given, confirm delivered; proof of delivery | P1 |
| 7 | Offer countdown, accept confirmation, "offer taken / expired" | P1 |
| 8 | Chat screen, call masking, customer unreachable flow | P1 |
| 9 | Offline / connection lost / GPS off states (customer has them, courier doesn't) | P1 |
| 10 | Cash settlement view: what I owe, how/where to hand over, settlement history | P1 |
| 11 | Weekly view (toggle exists, no screen), trip detail, payout history | P2 |
| 12 | Navigation deep link (Google Maps/Waze) from route map | P2 |
| 13 | Vehicle switch (the badge "Bicycle" on radar — can they change mid-shift?) | P2 |
| 14 | Support / safety (SOS), rate customer | P2 |
| 15 | Active tab empty state when no order | P2 |

### Admin — sidebar has 7 items, 4 have screens
| # | Missing | Sev |
|---|---|---|
| 1 | **Orders list + order detail** (timeline, items, receipt photo, chat log, cash, actions: reassign, cancel, adjust fee, refund) | P0 |
| 2 | **Live Orders Map** full screen (sidebar item has no page) | P1 |
| 3 | **Issues / support queue** — customer report (20) lands nowhere | P0 |
| 4 | **Courier profile** ("View Profile" button): ID docs, approve/reject with reason, suspend, trip history, ledger, request more docs | P0 |
| 5 | **Settle Balance** modal (amount, method, confirmation, receipt) | P0 |
| 6 | Customers page (sidebar), block/unblock, order history | P1 |
| 7 | Settings: zones/polygons, commission %, radius/timeouts, admin roles, notification templates, support contacts | P1 |
| 8 | Pricing: draft vs published, change history, per-zone override, surge/night/rain, cancel-fee rules | P1 |
| 9 | Fleet table: filters (status, vehicle), sort, pagination, reject for Pending ID, reason for suspension | P1 |
| 10 | Finance: export CSV, date range picker (only a pill), per-courier statement, settlement history | P1 |
| 11 | Audit log, admin login/2FA | P1 |
| 12 | Overview table: row click-through, filters. "Showing 5 of 47 active" but rows include **Delivered** (not active) | P2 |

---

## 4. Order status vocabulary doesn't line up

| Customer sees | Courier action | Admin badge |
|---|---|---|
| Courier assigned | (accept) | — missing |
| Shopping at X | Arrived at Shop | Buying |
| (substitution needed) | — | — missing |
| On the way | Picked Up Items | On the Way |
| Delivered | Delivered to Customer | Delivered |
| Canceled / Replacing | — | — missing |

Admin needs: Matching, Awaiting acceptance, Assigned, Buying, Awaiting customer approval, On the way, Delivered, Canceled, Reassigning, Issue. Define one canonical enum (see PLAN.md §3) and map labels per role.

---

## 5. Screen-by-screen notes

**Customer**
- 01/02 Home: good RTL mirror. Arabic uses Arabic-Indic digits (١٤٠, ٠٫٨) while the rest of the app (and prices) use Western digits — pick one for numbers/currency. Only Home has an Arabic version; the other 19 need it. Language toggle label differs between screens (`عربي` alone vs `EN / عربي`).
- Named Home shows "18 couriers nearby" + a live-order banner; numbered Home has neither. The banner is useful, keep it.
- 03 GPS off: good. Header badge says "GPS off" but the primary CTA says "Use Home – Giza" — fine; just make sure "Enter a new address" has a destination.
- 04: "Eligible up to 5 km and 8 km" — ambiguous (km and kg missing units pairing). Write "up to 5 km / 8 kg". Estimated receipt "optional" but cash due depends on it — show "+ items" as unknown if blank.
- 05: error is clear. Add "split into 2 orders" action rather than only "Edit order". Missing sibling errors: too far (>25 km), outside zone, shop closed.
- 06: no timer/progress; "Stop searching" is the only action — fine, add "searching up to N min".
- 07: no courier photo/ETA-to-customer; fee differs by vehicle (47 vs 51) with no explanation why.
- 08/09/10: good, but 10 says "We won't confirm a new price for you" — keep; add expiry on the quote.
- 11: "Cancel order" button; 13 replaces it with "Get help" — define the cancel cutoff clearly (screen 15: "ends after checkout"; what is "checkout" in system terms? → status AT_SHOP + first item bought / receipt uploaded).
- 12: no countdown; no "ask courier" chat shortcut.
- 14: offline banner good; add "your courier is still delivering" reassurance and last-known ETA.
- 15/16: cancellation fee is hard-coded 0. If a courier already travelled 10 min, who pays? Policy decision.
- 17: no way to see which courier dropped or why; fine for MVP.
- 18: "Cash paid 282" — add tip option? (Egypt: common.) "View shop receipt" good.
- 19: past order shows only total; add vehicle/courier and reorder shortcut.
- 20: three issue categories good; add photo upload.

**Courier**
- Radar: "Auto-refreshing" with no timestamp; "Best Match" label undefined; Skip has no reason / no effect on score; zone label "Dokki & Mohandessin Zone" implies zones that admin can't configure.
- Active order: top bar phone/chat icons are small; Receipt field is available **before** "Arrived at Shop" — gate it; "Collect from customer 283" should update live with receipt; slider mentioned in the brief became a plain button (fine, keep).
- Earnings: Daily/Weekly toggle but no weekly layout; trip rows have no date for weekly.

**Admin**
- Overview: "Today's Revenue 18,420" with "3,190 delivery fees" — 18,420 includes item receipts (GMV) and is **not** Hatly revenue. Rename ("Order value" vs "Hatly revenue"). Status pill "On the Way" wraps/clips. Map legend lacks vehicle colors.
- Pricing: see §1.10. Fee simulator is good; add the "Vehicle tier" source of truth and show eligibility result ("Not eligible: foot > 1.5 km").
- Couriers: suspended courier with 920 EGP owed has the same green "Settle Balance" as everyone; show debt-recovery state. No distinction between rating "—" and 0.
- Finance: totals reconcile (512 trips, 24,680 / 3,702 / 20,978) — good. "Giza & Central Cairo" zones list is hard-coded; needs a zones concept.

---

## 6. Cross-cutting

- **Accessibility:** much 11–12 px grey text; status pills (amber on pale amber) are low contrast; verify against WCAG AA. Tap targets on courier icons < 44 px.
- **Terminology:** courier/driver/delivery/rider — one word. "Order" vs "request". "Shop receipt" vs "items".
- **States missing everywhere:** loading skeletons, empty states, error toasts, permission prompts (location, notifications).
- **Language:** Arabic RTL only on one screen; Cairo font for Arabic is mentioned in the brief — confirm it's loaded.
- **Legal/safety:** age-restricted and prescription items, courier insurance/ID, data privacy for customer phone numbers (masking), receipts photos retention.

---

## 7. Suggested fix order

1. Lock the 5 business decisions: matching model, who holds cash/what settlement means, courier payout %, rounding, weight→vehicle rule.
2. Align the named set to the numbered set (fee 47, "courier", enum labels).
3. Design the missing P0 screens: courier cancel + substitution + the 2 other CTA states, admin order detail + courier profile + settle modal + issues queue, auth/onboarding for both apps, structured item list.
4. Then P1 flows (chat, rating, support, timers, zones/settings).
5. Translate every screen to Arabic RTL and run an accessibility pass.
