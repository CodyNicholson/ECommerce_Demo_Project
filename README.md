# Harbor & Pine Co. — E-commerce demo

A realistic, end-to-end retail demo for a fictional company that sells through **three points of sale**:

| Point of sale | Client | API surface (EcommerceDIL) |
|---|---|---|
| 🖥️ Website | **EcommerceWebApp** (Next.js 16 + React 19) | `WebController` → `/api/web/v1/*` |
| 📱 Mobile app (iOS / Android) | *not built — backend only* | `MobileController` → `/api/mobile/v1/*` |
| 🏬 Physical stores (POS registers) | *register software not built — backend only* | `InStoreController` → `/api/instore/v1/stores/{storeId}/*` |

```
 EcommerceWebApp (Next.js, :3001) ──┐
 Mobile app  (iOS / Android)  ──────┼──►  EcommerceDIL (Kotlin + Spring Boot, :5080) ──►  PostgreSQL (:5434, schema "shop")
 Store registers (POS)  ────────────┘     Web / Mobile / InStore controllers
                                           shared OrderService (pricing, tax, inventory, loyalty)
```

**DIL** = Data Integration Layer: the only thing that talks to the database. All three channels share one
pricing / promotion / tax / inventory / loyalty pipeline, so an order looks the same no matter where it was placed,
and a customer's order history includes web, app and in-store purchases.

## Quick start (Docker, everything)

```bash
docker compose --profile full up -d --build
```

- Storefront: http://localhost:3001
- API docs (Swagger UI): http://localhost:5080/swagger-ui.html · OpenAPI JSON: http://localhost:5080/openapi/v1.json
- Postgres: `localhost:5434`, db `ecommerce_demo`, user `ecommerce` / `ecommerce_dev_password`

The schema and seed data load automatically the first time the database volume is created.
To reset the data: `docker compose down -v` and start again.

## Public deployment (Cloudflare tunnel)

`./pipeline-run.sh` (git-ignored, server-only) deploys `docker-compose.deploy.yml` behind the Cloudflare tunnel,
which routes to `http://rixus-frontend:80` on the `tunnel-net` Docker network. It removes **all** containers on the host.

```
cloudflared ─tunnel-net─► proxy (nginx, rixus-frontend) ─edge-net─► web (Next.js) ─app-net─► dil (API) ─db-net─► db
```

- Only the nginx proxy is public. The API (web, mobile and in-store routes) and Postgres are not reachable from the
  internet or from the proxy; `edge-net`, `app-net` and `db-net` are internal (no route out).
- The proxy takes the visitor IP from `CF-Connecting-IP` and applies per-IP rate limits (pages 10 r/s, Server Action
  POSTs 30/min), allows only GET/HEAD/POST, caps request size, adds security headers and marks cookies `Secure`.
- Containers run non-root with read-only filesystems, no capabilities and memory/process limits (Postgres keeps its
  default capabilities).
- Secrets live in the git-ignored `.env` (see `.env.example`): `DB_PASSWORD` is generated on the first deploy;
  `TUNNEL_TOKEN` is read from the environment, or `.env` as a fallback.
- Visitors can sign in as any demo customer and place orders. To restore the seed data:
  `docker compose -f docker-compose.deploy.yml down && docker volume rm ecommerce_demo_pgdata`, then run the pipeline again.

## Local development

```bash
docker compose up -d db                       # Postgres only, seeded
```

```bash
cd EcommerceDIL && ./gradlew bootRun                  # API on http://localhost:5080
```

```bash
cd EcommerceWebApp && npm install && npm run dev       # storefront on http://localhost:3001
```

Requirements: Docker, JDK 21 (Gradle downloads itself via the wrapper), Node.js 20+.

### Demo sign-in

The storefront has no passwords (it's a demo). Sign in with any seeded customer email, e.g.
`sophia.martin@example.com` (Platinum; has web, app and in-store orders) — the sign-in page lists a few more.

Useful promo codes: `HOLIDAY2026` (20% off $100+), `WELCOME10`, `SAVE20` ($20 off $150), `FREESHIP` (web),
`APPONLY15` (mobile only), `INSTORE5` (registers only).

## What's in the data

Generated deterministically by `EcommerceDIL/Database/seed-generator/generate-seed.mjs` (two years of history ending 5 Dec 2026):

| | |
|---|---|
| Catalog | 6 departments, 22 categories, 20 brands, 6 suppliers, **172 products** (SKU, UPC barcode, list/sale price, cost, attributes), price history |
| Locations | 6 stores (Seattle, Portland, Denver, Austin, Chicago, Boston) with time zones and hours, 2 fulfillment centers (Reno, Columbus) |
| Inventory | Stock on hand / reserved / reorder point for every product at every location |
| People | 450 customers with addresses and Pine Rewards loyalty (tiers + points), 48 store employees, 23 registers, 293 registered mobile devices |
| Orders | **6,500 orders** (~40% web, 28% app, 32% in store), 12.5k line items, payments, carrier shipments with tracking, status timelines, ~320 returns/refunds |
| Engagement | ~2,100 product reviews, wishlists, 8 promotions (some channel-specific) |

Business rules modelled: free shipping over $75, state sales tax, regional fulfillment-center routing with fallback,
buy-online-pickup-in-store reservations, loyalty points and tier upgrades, partial/full refunds back to the original tender.

## Repository layout

```
docker-compose.yml          Postgres (+ API and web app with --profile full)
EcommerceDIL/               Kotlin / Spring Boot 4 REST API (JdbcClient + PostgreSQL JDBC) — see EcommerceDIL/README.md
  src/main/kotlin/…/web/    WebController, MobileController, InStoreController
  Database/                 01_schema.sql, 02_seed.sql, seed-generator/
EcommerceWebApp/            Next.js storefront — see EcommerceWebApp/README.md
```
