# EcommerceDIL — Data Integration Layer

Kotlin / Spring Boot 4 REST API in front of the Harbor & Pine Postgres database. One controller per point of sale,
all sharing the same repositories and `OrderService`.

**Stack:** Kotlin 2.4 on Java 21 · Spring Boot 4.2 (Spring MVC, `JdbcClient` with plain SQL, `@Transactional`) ·
Jackson 3 · PostgreSQL JDBC driver · springdoc-openapi (Swagger UI) · Spring Boot Actuator · Gradle (Kotlin DSL) wrapper.

```bash
./gradlew bootRun        # http://localhost:5080  (Swagger UI at /swagger-ui.html, OpenAPI JSON at /openapi/v1.json)
./gradlew bootJar        # build/libs/ecommerce-dil.jar  ->  java -jar build/libs/ecommerce-dil.jar
```

Needs a JDK 17+ to run Gradle; the build compiles with a Java 21 toolchain (Gradle finds an installed JDK 21).
Settings live in `src/main/resources/application.yml` and default to the Docker Compose database on port 5434.
Override any of them with environment variables, e.g. `SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME`,
`SPRING_DATASOURCE_PASSWORD`, `SERVER_PORT`, `APP_CORS_ALLOWED_ORIGINS`. Health check: `GET /health`.

Sample requests for every channel: [EcommerceDIL.http](EcommerceDIL.http).

## Controllers

Every controller is versioned in its path: `/api/{channel}/v{n}`. The base paths live in `controller/ApiRoutes.kt`;
a breaking change gets a new version beside the old one, so clients that haven't updated keep working.

### `WebController` — `/api/web/v1` (used by EcommerceWebApp)
| Method | Route | Purpose |
|---|---|---|
| GET | `categories`, `brands` | Category tree with counts, brands |
| GET | `products?search&category&brand&minPrice&maxPrice&onSale&sort&page&pageSize` | Catalog search (sort: featured, best_selling, rating, price_asc, price_desc, newest, name) |
| GET | `products/featured`, `products/best-sellers`, `products/deals` | Merchandising rails |
| GET | `products/{slug}` | Product page: attributes, rating breakdown, per-store availability, related items |
| GET/POST | `products/{id}/reviews` | Reviews (verified-purchase flag computed from order history) |
| GET | `stores`, `promotions` | Store list, active web promotions |
| POST | `users/login` | Demo sign-in by email (no password) for customers, employees and admins: the account's role, permissions and customer id |
| GET | `users/{userId}` | The signed-in account, re-read on every request so role changes apply at once (`404` if disabled) |
| POST | `customers/login` | Demo sign-in by email, customers only (kept for older clients) |
| GET | `customers/{id}`, `customers/{id}/loyalty` | Profile + addresses, rewards balance and tier progress |
| GET | `customers/{id}/orders`, `customers/{id}/orders/{orderNumber}` | Cross-channel order history and full order detail |
| GET/PUT/DELETE | `customers/{id}/wishlist[/{productId}]` | Wishlist |
| POST | `promotions/validate`, `orders` | Promo check and checkout (ship-to-home or store pickup) |

### `MobileController` — `/api/mobile/v1` (for the iOS / Android app)
Compact `MobileProductCardDto` payloads.
| Method | Route | Purpose |
|---|---|---|
| GET | `config` | Remote config: forced upgrade (via `X-App-Version`), feature flags, shipping rules |
| POST/GET | `devices`, `devices/{uuid}` | Register device + push token (call on launch) |
| GET | `home?customerId` | Whole home screen in one call: greeting, loyalty, promos, categories, featured, best sellers, deals, latest order |
| GET | `products`, `products/{id}`, `products/{id}/reviews` | Browse |
| GET | `products/scan/{upcOrSku}` | In-app barcode scanner |
| GET | `stores/nearby?lat&lng&radiusKm`, `stores/{id}/availability/{productId}` | GPS store locator, stock check |
| POST | `auth/login` | Demo sign-in |
| GET | `customers/{id}/loyalty`, `customers/{id}/orders[/{orderNumber}[/tracking]]` | Rewards, history, tracking timeline |
| GET/PUT/DELETE | `customers/{id}/wishlist[/{productId}]` | Wishlist |
| POST | `promotions/validate`, `orders` | App checkout (Apple Pay / Google Pay / card / PayPal); device must be registered |

### `InStoreController` — `/api/instore/v1/stores/{storeId}` (for store registers)
| Method | Route | Purpose |
|---|---|---|
| GET | `` | Store profile, registers and staff (register boot-up) |
| GET | `products/{upcOrSku}` | Price check / scan with on-hand quantity at this store |
| GET | `inventory?search&lowStockOnly` | Store stock with reorder flags |
| GET | `customers/lookup?loyaltyNumber|phone|email` | Find a rewards member at the counter |
| POST | `promotions/validate`, `sales` | Ring up a sale (scanned codes or product ids; cash change calculated) → receipt |
| GET | `sales?date`, `orders/{orderNumber}` | Transaction journal, receipt lookup (any channel) |
| POST | `returns` | Return any order at the counter: restock, refund to original tender, adjust loyalty |
| GET/POST | `pickups`, `pickups/{orderNumber}/complete` | Buy-online-pickup-in-store hand-off |
| GET | `reports/daily?date` | End-of-day Z-report in the store's local time zone |

### `AnalyticsController` — `/api/analytics/v1` (shopping-behavior events, every channel)
| Method | Route | Purpose |
|---|---|---|
| POST | `events` | Ingest up to 50 events from EcomAnalyticsLib (`202`; duplicate `eventId`s ignored). Upserts the session, stores searches, links the anonymous id to the customer on `identify` and backfills their earlier events |
| GET | `reports/zero-result-searches?limit` | Searches with no results, most frequent first |
| GET | `reports/product-funnel?limit` | Per product: sessions that viewed, added to cart and purchased |
| GET | `reports/cart-abandonment?limit` | Sessions with cart adds and no order (`isAbandoned` after 30 idle minutes) |
| GET | `reports/overview?days&minSessions` | Everything the staff dashboard shows for the last `days` (1-365, UTC): totals, funnel, daily series, devices, top and zero-result searches, top products, abandoned carts. Aggregates only, no customer or session ids; a search term appears once `minSessions` (default 2) sessions searched for it |

The storefront's `/api/analytics` route validates batches and sets `customerId` from its session before forwarding them here.

### `UsersController` — `/api/admin/v1` (users and roles; Swagger section **Users (admin)**)
| Method | Route | Purpose |
|---|---|---|
| GET | `users?role&search&page&pageSize` | Users with role and permissions, admins first; filter by role, search email or name |
| GET | `users/{userId}` | One user with permissions and role-change history |
| GET | `roles` | Each role, the permissions it grants and how many active users hold it |
| PUT | `users/{userId}/role` | Elevate or lower a role: `{"role": "EMPLOYEE", "changedBy": "admin@harborpine.example.com", "reason": "…"}`. Audited; the last active admin can't be demoted (`409`) |

Roles are cumulative and defined once in `model/UserDtos.kt`: `CUSTOMER` (`shop.checkout`, `account.view`),
`EMPLOYEE` (+ `analytics.view`), `ADMIN` (+ `users.view`, `users.manage`). Customers and employees get an account in
`04_users.sql`, and a customer or employee added later gets one at first sign-in. Like every DIL route these are
internal: the public deployment never exposes the DIL.

Errors are RFC 9457 problem details (`404` not found, `400` validation, `409` stock / state conflicts); the message is in `title`.
Timestamps are ISO-8601 with offset; calendar dates (`estimatedDelivery`, `openedOn`, `hiredOn`, report `date`) are plain `yyyy-MM-dd`.

## Project layout

```
build.gradle.kts                      Dependencies and Kotlin / Java toolchain settings
src/main/resources/application.yml   Port, datasource, CORS origins, OpenAPI paths, /health
src/main/kotlin/com/harborpine/dil/
  EcommerceDilApplication.kt          Entry point (runs in UTC)
  controller/                         WebController, MobileController, InStoreController, AnalyticsController, UsersController, ApiRoutes (versioned base paths)
  data/                               CatalogRepository, CustomerRepository, OrderRepository, StoreRepository, AnalyticsRepository, UserRepository (SQL via JdbcClient)
  service/OrderService.kt             Shared checkout pipeline (pricing, promos, tax, fulfillment routing, inventory, payments, loyalty) and returns
  model/Dtos.kt, AnalyticsDtos.kt, UserDtos.kt   Request/response contracts; roles and permissions
  error/ApiException.kt               ApiException + problem-details exception handler
  config/WebConfig.kt                 CORS, OpenAPI metadata, "/" -> Swagger UI
Dockerfile                            Multi-stage build (Gradle on JDK 21 -> JRE 21 runtime)
Database/                             01_schema.sql, 02_seed.sql, 03_analytics.sql, 04_users.sql, 05_analytics_demo_data.sql, seed-generator/
```

## Database

Schema `shop` (see `Database/01_schema.sql`): categories, brands, suppliers, products, product_price_history,
locations (stores + warehouses), inventory, employees, registers, tax_rates, customers, addresses, mobile_devices,
wishlist_items, product_reviews, promotions, orders, order_items, order_status_history, payments, shipments, returns,
plus reporting views `v_product_ratings` and `v_daily_sales_by_channel`.

Schema `analytics` (see `Database/03_analytics.sql`): `event`, `web_session`, `search`, `identity_link`, and views
`v_zero_result_searches`, `v_product_funnel`, `v_cart_abandonment`. No personal data: customers are `customer_id` only.
`Database/05_analytics_demo_data.sql` adds ~2,600 synthetic sessions over the last 90 days for the dashboard demo
(marked by `anonymous_id` starting `d0000001-`; the file shows how to remove or regenerate them).

Accounts (see `Database/04_users.sql`): `shop.users` (email, display name, role `CUSTOMER`/`EMPLOYEE`/`ADMIN`, link to
the customer or employee record, active flag) and `shop.user_role_changes` (who changed whose role, when and why).

Regenerate the seed after changing the generator:

```bash
node Database/seed-generator/generate-seed.mjs
```
