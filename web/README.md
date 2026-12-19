# Hatly web (Next.js 15 · Tailwind v4 · Supabase)

One app, three areas:

| Route | Who | Notes |
|---|---|---|
| `/c/*` | Customer | Mobile-first PWA |
| `/d/*` | Courier | Mobile-first PWA, location tracking while online |
| `/admin/*` | Admin | Desktop dashboard, email + password login (`/login?role=admin`) |
| `/login` | All | Phone OTP (customers, couriers) |
| `/go/order/[id]` | Push landing | Redirects to the right order screen for the user's role |

## Run
```bash
cd web
cp .env.example .env.local   # fill in Supabase URL, anon key, VAPID public key
npm install
npm run dev                  # http://localhost:3000
npm run typecheck
npm run build
```

## Structure
- `lib/` supabase client, `api.ts` (Edge Function wrappers + error texts), `hooks.ts` (session, realtime order/offers/notifications), `push.ts`, `i18n.tsx` + `dict/*` (EN/AR strings per area), `status.ts`
- `components/ui.tsx` shared UI kit, `Map*.tsx` Leaflet map, `NotificationUI.tsx` bell, primer, center, preferences
- `public/sw.js` service worker (push + click routing; deliberately no offline caching)

## Rules for contributors
- Order state changes only through `orderEvent()` (the `apply_order_event` RPC). Never update `orders` directly.
- Money numbers come from the server; the client never computes what a customer pays.
- Use logical Tailwind classes (`ms-`, `pe-`, `start-`) so Arabic RTL works. Digits stay Western.
