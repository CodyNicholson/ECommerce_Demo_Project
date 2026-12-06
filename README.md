# Harbor & Pine Co. — E-commerce demo

A realistic, end-to-end retail demo for a fictional company that sells through **three points of sale**:

| Point of sale | Client | API surface (EcommerceDIL) |
|---|---|---|
| 🖥️ Website | **EcommerceWebApp** (Next.js 16 + React 19) | `WebController` → `/api/web/v1/*` |
| 📱 Mobile app (iOS / Android) | *not built — backend only* | `MobileController` → `/api/mobile/v1/*` |
| 🏬 Physical stores (POS registers) | *register software not built — backend only* | `InStoreController` → `/api/instore/v1/stores/{storeId}/*` |

```
 EcommerceWebApp (Next.js, :3001) ──┐   (+ EcomAnalyticsLib: shopping-behavior events → /api/analytics → DIL)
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
cd EcomAnalyticsLib && npm install && npm run build   # analytics library (the web app installs the built copy)
```

```bash
cd EcommerceWebApp && npm install && npm run dev       # storefront on http://localhost:3001
```

After changing the library, rebuild and reinstall it into the web app with `npm run analytics:refresh` (in `EcommerceWebApp`).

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

## Shopping-behavior analytics

The storefront records how people shop (searches, including ones with no results, product and list views,
cart changes, checkout steps, promo codes, purchases) with **EcomAnalyticsLib**, a React/TypeScript library in
`EcomAnalyticsLib/` (see its README). Events flow:

```
browser (EcomAnalyticsLib) ──batches──► EcommerceWebApp /api/analytics ──► EcommerceDIL /api/analytics/v1/events ──► Postgres schema "analytics"
                                         validates, re-scrubs, sets the          dedupes, sessions, searches,
                                         customer from the session cookie        identity links + backfill
```

- Tables: `analytics.event`, `web_session`, `search`, `identity_link`, in their own schema with no personal data
  (customers appear only as `customer_id`). Defined in `EcommerceDIL/Database/03_analytics.sql`.
- Reports (DIL, internal only): `GET /api/analytics/v1/reports/overview`, `/zero-result-searches`, `/product-funnel`,
  `/cart-abandonment` (also views `analytics.v_*` for SQL).
- **Dashboard:** staff see it in the storefront at **`/admin/analytics`** (see *Accounts and roles* below). It shows
  aggregates only, so it can be demoed on the public site.
- **How it works:** the green **How it works** button on the dashboard opens **`/admin/how-it-works`**, a tour of the
  whole project for non-technical audiences: a system diagram of the web app, analytics library, DIL and database, a
  sequence diagram for each flow (browse, product, cart, sign-in, checkout, the event pipeline, the dashboard, role
  changes) marking where analytics is captured, the privacy rules, and diagrams of every database table.
- **Demo history:** `05_analytics_demo_data.sql` adds ~2,600 synthetic sessions over the last 90 days so the dashboard
  has something to show. Its rows are marked (`anonymous_id` starting `d0000001-`); the file explains how to remove or
  regenerate them.

## Accounts and roles

Everyone who signs in has a user account (`shop.users`, `Database/04_users.sql`) with one role. Roles are cumulative:

| Role | Who | Permissions |
|------|-----|-------------|
| `CUSTOMER` | every customer | `shop.checkout`, `account.view` |
| `EMPLOYEE` | every store employee | + `analytics.view` (the `/admin/analytics` dashboard and `/admin/how-it-works`) |
| `ADMIN` | `admin@harborpine.example.com` (demo) | + `users.view`, `users.manage` |

Sign-in is passwordless in this demo: the sign-in page lists demo customers and two staff accounts
(`admin@harborpine.example.com`, `alexander.robinson.1@harborpine.example.com`). Anyone can open the dashboard that
way, which is the point of the demo; it is why the dashboard shows aggregates only.

Admins manage users in the storefront at **`/admin/users`**: filter and search users, see what each role grants, open a
user to see their role history and elevate or lower their role. Changes are audited with the admin's email. On the
public demo the demo admin account itself can't be changed there, so nobody can lock the demo out.

The same is available in the DIL's Swagger UI (http://localhost:5080/swagger-ui.html, **Users (admin)**):
`GET /api/admin/v1/users` (filter by `role`, search by email or name), `GET /api/admin/v1/users/{id}` (permissions
and role history), `GET /api/admin/v1/roles`, and `PUT /api/admin/v1/users/{id}/role` to elevate or lower a role
(recorded with who and why; the last admin can't be demoted). A change applies on the user's next page load.

**Existing databases:** init scripts only run on a fresh volume, so apply the newer scripts once (each is safe to repeat):

```bash
docker exec -i ecommerce-demo-db psql -U ecommerce -d ecommerce_demo < EcommerceDIL/Database/03_analytics.sql
```

```bash
docker exec -i ecommerce-demo-db psql -U ecommerce -d ecommerce_demo < EcommerceDIL/Database/04_users.sql
```

```bash
docker exec -i ecommerce-demo-db psql -U ecommerce -d ecommerce_demo < EcommerceDIL/Database/05_analytics_demo_data.sql
```

## Repository layout

```
docker-compose.yml          Postgres (+ API and web app with --profile full)
EcommerceDIL/               Kotlin / Spring Boot 4 REST API (JdbcClient + PostgreSQL JDBC) — see EcommerceDIL/README.md
  src/main/kotlin/…/        WebController, MobileController, InStoreController, AnalyticsController, UsersController
  Database/                 01_schema.sql, 02_seed.sql, 03_analytics.sql, 04_users.sql, 05_analytics_demo_data.sql, seed-generator/
EcommerceWebApp/            Next.js storefront — see EcommerceWebApp/README.md (Docker build context: repo root)
EcomAnalyticsLib/           React/TypeScript shopping-analytics library used by the storefront — see EcomAnalyticsLib/README.md
proxy/                      Hardened nginx in front of the storefront (public deployment)
```
