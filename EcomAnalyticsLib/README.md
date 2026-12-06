# EcomAnalyticsLib (`ecom-analytics-lib`)

Shopping-behavior analytics for the Harbor & Pine storefront. It provides:

- a **versioned event schema** (`SCHEMA_VERSION = 1`) for search, browse, cart, checkout and identity events;
- a **browser tracker** that batches events, persists unsent ones, retries with backoff and uses `sendBeacon` when the page is hidden;
- **React bindings**: a provider, hooks and drop-in `<Track…>` components that work from React Server Components;
- **server-side validation** (`validateBatch` / `parseBatch`) for the endpoint that receives the batches.

It has no runtime dependencies; `react` (18+) is a peer dependency of the `/react` entry point only.

| Import | Use it for | Runs in |
|---|---|---|
| `ecom-analytics-lib` | `createTracker`, transports, schema types, `scrubText` | browser |
| `ecom-analytics-lib/react` | `AnalyticsProvider`, `useAnalytics`, `useTrackOnce`, `<TrackProductView>`, `<TrackSearch>`, `<TrackProductList>`, `<TrackOnMount>` | React client (`"use client"`) |
| `ecom-analytics-lib/server` | `parseBatch`, `validateBatch`, limits | any server runtime |

## Develop

```bash
npm install
```

```bash
npm test          # vitest + jsdom + Testing Library
```

```bash
npm run build     # dist/: ESM + .d.ts for all three entry points
```

`.npmrc` sets `legacy-peer-deps` to work around an npm 10.9 bug with vitest's optional peers.

## Use it in a React / Next.js app

EcommerceWebApp depends on it as `"ecom-analytics-lib": "file:../EcomAnalyticsLib"` with `install-links=true` in its `.npmrc`,
so npm installs a **copy** of the built package (one React, no symlink outside the app). Build the library first, and after
changing it run `npm run analytics:refresh` in the app.

```tsx
"use client";
import { AnalyticsProvider, httpTransport } from "ecom-analytics-lib/react";

const config = { transport: httpTransport("/api/analytics"), channel: "WEB" as const };

export function Analytics({ customerId, children }: { customerId: number | null; children: React.ReactNode }) {
  // customerId: the signed-in customer's internal id (null when signed out). Changes call identify() / reset().
  return <AnalyticsProvider config={config} customerId={customerId}>{children}</AnalyticsProvider>;
}
```

Track from anywhere below the provider:

```tsx
// Server Components can render these directly (props must be serializable):
<TrackProductView product={{ productId, price, listPrice, salePrice, inStockOnline, storesWithStock }} />
<TrackSearch query={q} resultCount={total} filters={{ category: "tents" }} />
<TrackProductList listId="category:tents" items={products.map((p) => ({ productId: p.productId, price: p.price }))} />

// Client code:
const analytics = useAnalytics();
analytics.track("add_to_cart", { productId, price, quantity: 1, cartValue, cartItemCount });
```

`useTrackOnce(type, props, key)` sends once per key, so re-renders and React Strict Mode don't create duplicates.
`<TrackProductList>` waits until the list scrolls into view (IntersectionObserver).

Receive batches on the server:

```ts
import { parseBatch } from "ecom-analytics-lib/server";

export async function POST(request: Request) {
  const result = parseBatch(await request.text(), { channels: ["WEB"] });
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  const customerId = /* from YOUR session, never from the browser */ null;
  const events = result.events.map((e) => ({ ...e, customerId }));
  // forward `events` to storage …
  return Response.json({ accepted: events.length }, { status: 202 });
}
```

## Event catalog

Every event has the envelope `eventId` (UUID; duplicates are dropped downstream), `schemaVersion`, `type`, `occurredAt`,
`anonymousId`, `sessionId`, `customerId`, `channel`, `context` (path without query string, external referrer host, landing
path, UTM, coarse device type and viewport) and `consent`.

| Area | Events |
|---|---|
| Session & identity | `session_start` (automatic), `page_view`, `identify`, `sign_out` |
| Search & browse | `search` (query, result count, filters), `filter_applied`, `product_list_view` (impressions with positions), `product_click`, `product_view` (price shown at that moment, online stock, stores with stock) |
| Cart | `add_to_cart`, `remove_from_cart`, `cart_quantity_change`, `cart_view` (unit price and cart value after the change) |
| Checkout & fulfillment | `checkout_start`, `fulfillment_selected` (ship / pick up + store), `promo_code_applied`, `payment_method_selected` (type only), `checkout_error`, `order_completed` (lines with list and paid price, totals) |
| Engagement | `wishlist_add`, `wishlist_remove` |

The full shapes are the `EventPropertiesMap` type in `src/schema.ts`; the runtime rules are in `src/server/spec.ts`.
Cart abandonment isn't an event: it's derived downstream (cart events in a session without `order_completed`).

Sessions end after 30 minutes of inactivity or when the visitor arrives from a different campaign (UTM).

## Privacy behavior

- **No personal data in events.** Customers are internal ids only. Keys such as `email`, `phone`, `firstName`, `address`,
  `cardNumber` are stripped from any properties. Paths are sent without query strings.
- **Free text is scrubbed** in the browser and again by `validateBatch`: emails, phone numbers, runs of 9+ digits and
  street addresses become `[email]`, `[phone]`, `[number]` and `[address]`.
- **Consent.** `setConsent({ analytics: false })` stops collection and clears the queue; the choice is remembered.
  `defaultConsent` sets the starting value. Events without analytics consent are rejected by the server validator.
- **Global Privacy Control.** When the browser sends GPC, every event carries `consent.saleOptOut: true`, and it can't be
  turned off. Downstream, sessions keep a `sale_opt_out` flag so opted-out shoppers can be excluded before any sale or sharing.
- **Identity.** The anonymous id is a random UUID in localStorage, mirrored to a first-party `eal_aid` cookie. `reset()`
  (sign-out) rotates it. The receiving server, not the browser, decides which customer an event belongs to.
