# Hatly — Business Rules (all decisions made)

I took every open decision from `SCREEN_REVIEW.md` and set a default. Every number is a **setting** in `pricing_rule_sets` (admin can change it); the defaults live in `core/src/rules.js`. Change a decision you disagree with and the tests tell you what else moves.

## 1. Decisions

| # | Question | Decision |
|---|---|---|
| D1 | Matching model | **Hybrid.** Customer picks an eligible courier → offer sent to that courier only (45 s). Decline/timeout → customer returns to the list (excluded couriers hidden). After 3 failed offers or a "Send to all eligible couriers" tap, the order goes to a **broadcast pool**: the courier radar feed (first to accept wins). So the radar is the fallback pool + offers addressed to me. |
| D2 | Who holds the cash | **Courier keeps the cash** (customer pays receipt + fee to the courier). The courier owes Hatly **only the commission**. "COD collected" is informational. |
| D3 | Settlement | Admin records the courier handing over the commission (cash / InstaPay / wallet). Partial allowed, overpayment blocked. Settlement is a ledger entry, never an edit. |
| D4 | Debt limit | Owed ≥ **500 EGP** → courier gets no new offers until settled (finishes any active order). Suspended couriers keep their debt visible. |
| D5 | Courier payout | **85% of delivery fee**, rounded to nearest EGP, minimum **25 EGP** (Hatly tops up the difference). Commission = fee − payout. 47 → 40 / 7. |
| D6 | Deadhead | Courier→shop distance beyond **1.5 km** earns **+2 EGP/km** paid by Hatly (not by the customer). |
| D7 | Rounding | Fee is summed unrounded and **rounded once** to the nearest EGP (47.2 → 47). |
| D8 | Weight vs vehicle | Light/Medium use the tier's **upper bound** (2 / 5 kg). **Heavy and Extra-heavy require a kg estimate** (slider). Foot ≤ 1.5 km & 3 kg; Bicycle ≤ 5 km & 8 kg; Motorbike ≤ 25 km & 30 kg. Over 30 kg or 25 km → not serviceable. |
| D9 | Vehicle fee | Foot +0, Bicycle +0, Motorbike +4 (editable in Pricing). |
| D10 | Cash cap | Estimated items ≤ **1,500 EGP** per order. |
| D11 | Cancel (customer) | Free until the courier arrives at the shop. After arrival, before buying: **10 EGP** (Hatly pays the courier immediately; fee added to customer's next order). After the first purchase (receipt submitted): no self-cancel — contact support; default = customer takes the items and pays. |
| D12 | Cancel (courier) | Allowed before purchase with a **required reason**; order → REASSIGNING → MATCHING, previous courier excluded. Each cancel = a strike (3 in 7 days → admin review). After purchase → must call support. |
| D13 | Receipt control | Actual > max(est × 1.25, est + 30) → **customer must approve** (3 min). Photo required if receipt ≥ 300 EGP or above the estimate. No estimate → up to 150 EGP free. |
| D14 | Substitution | Courier proposes (item, replacement, price delta). Customer approves/skips; **3 min timeout = skip** (never auto-approve). Items marked "exact match" can't be substituted — they can only be skipped. |
| D15 | Quote lifetime | 5 min. A courier/vehicle change that **raises** the fee needs customer re-approval; a lower fee applies automatically. |
| D16 | Shop closed | Courier reports it → customer picks another shop (re-quote) or cancels free. Hatly pays the courier 10 EGP trip compensation. |
| D17 | Customer unreachable | Courier waits at the drop-off: 5 min → wait fee applies; after **10 min + 2 call attempts** → no-show report → admin decides (deliver / fail). Customer charged 15 EGP no-show fee. |
| D18 | Payments | Cash only at launch. Tip optional, 100% courier. |
| D19 | One order at a time | A courier handles one active order (queueing later). |
| D20 | Online ID verification | Admin approves: national ID front/back, selfie, vehicle license (motorbike). Rejection requires a reason; courier can re-upload. |

## 2. Order lifecycle

```
DRAFT → MATCHING → AWAITING_ACCEPTANCE → ASSIGNED → AT_SHOP → ON_THE_WAY → AT_DROPOFF → DELIVERED
   side loops: AT_SHOP ↔ SUBSTITUTION_PENDING     AT_SHOP → RECEIPT_APPROVAL → ON_THE_WAY (or back to AT_SHOP)
               MATCHING → NO_COURIERS → MATCHING   ASSIGNED/AT_SHOP → SHOP_CLOSED_PENDING → MATCHING | CANCELED
               courier cancel → REASSIGNING → MATCHING        AT_DROPOFF → NO_SHOW_REVIEW → DELIVERED | FAILED
   exits:      CANCELED, FAILED
```
Implemented in `core/src/orderMachine.js` and mirrored in `supabase/migrations/0001_schema.sql` (`order_transitions` + `apply_order_event`).

## 3. Case catalogue

### Pricing & eligibility
| Case | Behaviour |
|---|---|
| Distance > 25 km | "Too far" screen, no courier request |
| Weight > 30 kg | "Too heavy — split the order" (screen 05) with **Edit order** and **Split into 2 orders** |
| Only motorbike fits | Only motorbike offered; fee +4 explained ("Motorbike tier") |
| No courier of an eligible vehicle online | NO_COURIERS screen (09): search again / edit / schedule later (future) |
| Quote expired | Re-quote automatically; if the fee rose, show before/after |
| Rules changed mid-order | Order keeps its `rules_version`; new rules apply to new orders only |
| Pickup outside any active zone | "We don't deliver there yet" + notify me |
| Estimated items > 1,500 | Block, ask to split |
| Estimated receipt empty | Allowed; cash due shows "items + 47 EGP" and the 150 EGP no-estimate allowance applies |

### Matching
| Case | Behaviour |
|---|---|
| Courier declines / times out | Back to customer's list, courier hidden; no penalty for decline, **missed offers** counted (3 in a row → auto-offline) |
| Two customers pick the same courier | First accept wins; the other offer is `withdrawn` and the customer sees "Karim is now busy" |
| Customer withdraws while pending | Offer withdrawn, courier sees "Request canceled" |
| Courier goes offline with pending offer | Offer expires immediately |
| Courier gets stale GPS (> 60 s) | Excluded from matching |
| Courier is blocked (debt/unverified) | Not offered; courier sees "Settle your balance to receive orders" |

### Shopping
| Case | Behaviour |
|---|---|
| Item out of stock | Propose replacement or skip; per-item "no substitutes" honored |
| Price differs from estimate | Courier enters actual receipt; over tolerance → approval; customer sees running total |
| Receipt photo missing | Blocked above 300 EGP / above estimate |
| Shop closed / wrong place | SHOP_CLOSED flow (D16) |
| Item restricted (prescription meds, alcohol, tobacco, cash, medicine requiring ID) | Blocked at order creation with policy text; courier may refuse and report |
| Customer doesn't answer approvals | Substitution → skip; receipt approval 3 min → admin ping, courier can wait or cancel w/o strike |

### Delivery & cash
| Case | Behaviour |
|---|---|
| Customer unreachable | D17 |
| Wrong address / pin far from building | Courier requests correction → customer confirms new pin; fee unchanged if ≤ +300 m else re-quote |
| Customer disputes receipt at door | Courier can't mark delivered without handoff confirmation; customer can open an issue (cash payment unchanged, support reviews) |
| Customer short of cash | Courier may hold the items; "payment problem" → support |
| Change/ big note | Customer notes "I'll pay with 500" at order; courier sees it |
| Courier connection lost | > 2 min: banner to admin; > 5 min: customer prompted + admin alert; > 10 min → admin can reassign |
| Customer connection lost | Order continues; push + SMS fallback |
| App killed mid-order | Courier app restores the active order from the server |

### Money
| Case | Behaviour |
|---|---|
| Fee 20 → payout 25 | Hatly subsidy 5 posted as PLATFORM_CREDIT |
| Courier cancels after arrival (not their fault: shop closed) | 10 EGP compensation from Hatly |
| Refund approved by support | Customer refunded in cash by Hatly out of band; courier clawback only if fault proven (REFUND_CLAWBACK entry) |
| Courier overpays settlement | Rejected |
| Settlement correction | New ADJUSTMENT entry; originals untouched |
| Courier suspended with debt | Debt stays; admin can settle / write off (ADJUSTMENT with reason) |

### Accounts & safety
| Case | Behaviour |
|---|---|
| Courier rating < 4.0 over 30 trips | Auto-flag for review |
| 3 cancels in 7 days | Auto-flag, offers paused for 24 h |
| Customer blocked | Cannot create orders; active orders finish |
| Customer abuse (repeated cancels at shop) | After 3 at-shop cancels, require a refundable prepayment (future) — flagged for now |
| Courier safety | SOS button → notifies admin with location |
| Privacy | Phones are masked; photos of receipts retained 90 days; IDs access-logged |

## 4. Notifications

| Event | Customer | Courier | Admin |
|---|---|---|---|
| Offer sent | — | push + sound + in-app (countdown) | — |
| Courier accepted | push | — | — |
| Arrived at shop / substitution / receipt approval | push (action needed) | — | — |
| On the way / arriving | push | — | — |
| Delivered | push + rate | earnings summary | — |
| No couriers / offer expired | in-app | — | alert if rate rising |
| Debt limit reached | — | push + banner | list |
| New courier signup | — | — | badge |
| New issue | confirmation | — | queue |
| Courier offline during active order | warning | — | alert |

## 5. Admin roles

| Role | Can |
|---|---|
| super | everything, manage admins, audit log |
| ops | orders, couriers (approve/suspend), live map, pricing, zones |
| finance | ledger, settlements, reports, exports |
| support | issues, order detail, refunds (approve up to a limit), customers |

Every admin write goes through an Edge Function that writes `audit_log`.

## 6. Corrected sample numbers for the design

Use these in the revised screens:

| Screen | Value |
|---|---|
| Delivery fee (2.4 km, medium, bicycle) | **47** |
| Payout (courier) | **40**; commission **7** |
| Courier earnings day (example: 14 trips, avg fee 48) | gross fees 672, **net earnings 571**, commission owed **101**, COD collected 3,180 (info) |
| Courier "Owed to Hatly" | 101 (not the 1,680 cash) |
| Admin "Pending commission settlement" | sum of owed commissions, not cash in hand |
| Admin "Today's order value" | rename of "Revenue"; **Hatly revenue** = commission − subsidies |
