# EcommerceWebApp — Harbor & Pine storefront

Next.js 16 (App Router, React 19, Tailwind CSS 4) storefront for the **website** point of sale.
All data comes from the EcommerceDIL `WebController` (`/api/web/v1/*`); the browser never calls the API directly —
server components and server actions do (see `lib/api.ts`).

```bash
npm install
npm run dev          # http://localhost:3001 (expects the DIL on http://localhost:5080)
```

Set `DIL_API_URL` in `.env.local` to point at a different API (see `.env.example`).

## Pages

| Route | What it does |
|---|---|
| `/` | Hero, categories, staff picks, active promo codes, markdowns, best sellers |
| `/products` | Search, category tree, brand / price / on-sale filters, sorting, pagination (all URL-driven) |
| `/products/[slug]` | Product detail, sizes/features, per-store availability, rating breakdown, paged & sortable reviews, related items, wishlist |
| `/cart` | Client-side cart (localStorage) with free-shipping nudges |
| `/checkout` | Ship-to-home (saved addresses) or store pickup, payment method, promo codes → places a real order via the DIL |
| `/account` | Profile, Pine Rewards card, addresses, recent orders, wishlist |
| `/account/orders` | Order history across website, app and in-store purchases, filterable by channel |
| `/account/orders/[orderNumber]` | Items, timeline, shipments + tracking numbers, returns, payments/refunds |
| `/account/login` | Demo sign-in by email (lists sample customers and staff accounts) |
| `/admin/analytics` | Staff dashboard (Employee and Admin roles): revenue, conversion, funnel, daily trend, devices, top and zero-result searches, top products, abandoned carts; 7 / 30 / 90 days |
| `/stores` | Store locator |

## Analytics

Shopping behavior is tracked with [EcomAnalyticsLib](../EcomAnalyticsLib/README.md), installed from `../EcomAnalyticsLib`
as a copy (`install-links=true` in `.npmrc`; build the library first, and run `npm run analytics:refresh` after changing it).

- `components/analytics.tsx` sets up the provider (in `app/layout.tsx`) with the signed-in customer and tracks page views.
- `components/cart.tsx` reports every cart change; `app/checkout/CheckoutForm.tsx` reports checkout steps and the purchase
  (the `placeOrder` server action returns a purchase summary priced by the DIL); product, search and list pages render
  `<TrackProductView>`, `<TrackSearch>` and `<TrackProductList>`.
- `app/api/analytics/route.ts` receives batches, validates them with `ecom-analytics-lib/server`, sets the customer from the
  session cookie and forwards them to the DIL. Set `NEXT_PUBLIC_ANALYTICS_DEBUG=1` in development to log events to the console.

## Accounts, roles and the admin area

Sign-in (`app/actions.ts`) calls the DIL's `POST /api/web/v1/users/login` and stores the user id in the httpOnly
`hp_user` cookie. `lib/session.ts` re-reads the account (role, permissions, customer id) from the DIL once per
request, so a role changed in the DIL's Swagger UI applies on the next page load.

- `getSessionUser()` / `can(user, "analytics.view")` for permission checks; `requireCustomerId(next)` for shopper pages.
- Customers shop as before. Staff accounts without a customer profile (the demo admin) go to `/admin` instead of
  `/account`, and checkout tells them to sign in as a customer.
- `/admin/analytics` needs `analytics.view`: signed-out visitors go to sign-in, customers see a "staff only" panel.
  It reads the DIL's aggregate `GET /api/analytics/v1/reports/overview`, so no customer data reaches the page.
- `/admin` is `noindex` and disallowed in `robots.txt`; events from `/admin` pages are not recorded as shopping behavior.
- Demo staff logins: `admin@harborpine.example.com` (Admin) and `alexander.robinson.1@harborpine.example.com` (Employee).

The Docker image is built from the repository root (`docker build -f EcommerceWebApp/Dockerfile .`) so it can include the library.

Product images are generated placeholders (`components/ProductImage.tsx`) keyed by category and color, so the demo works offline.
