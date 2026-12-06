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
| `/account/login` | Demo sign-in by email (lists sample customers) |
| `/stores` | Store locator |

Product images are generated placeholders (`components/ProductImage.tsx`) keyed by category and color, so the demo works offline.
