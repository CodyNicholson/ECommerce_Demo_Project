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
| POST | `customers/login` | Demo sign-in by email |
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

Errors are RFC 9457 problem details (`404` not found, `400` validation, `409` stock / state conflicts); the message is in `title`.
Timestamps are ISO-8601 with offset; calendar dates (`estimatedDelivery`, `openedOn`, `hiredOn`, report `date`) are plain `yyyy-MM-dd`.

## Project layout

```
build.gradle.kts                      Dependencies and Kotlin / Java toolchain settings
src/main/resources/application.yml   Port, datasource, CORS origins, OpenAPI paths, /health
src/main/kotlin/com/harborpine/dil/
  EcommerceDilApplication.kt          Entry point (runs in UTC)
  controller/                         WebController, MobileController, InStoreController, ApiRoutes (versioned base paths)
  data/                               CatalogRepository, CustomerRepository, OrderRepository, StoreRepository (SQL via JdbcClient)
  service/OrderService.kt             Shared checkout pipeline (pricing, promos, tax, fulfillment routing, inventory, payments, loyalty) and returns
  model/Dtos.kt                       Request/response contracts
  error/ApiException.kt               ApiException + problem-details exception handler
  config/WebConfig.kt                 CORS, OpenAPI metadata, "/" -> Swagger UI
Dockerfile                            Multi-stage build (Gradle on JDK 21 -> JRE 21 runtime)
Database/                             01_schema.sql, 02_seed.sql, seed-generator/generate-seed.mjs
```

## Database

Schema `shop` (see `Database/01_schema.sql`): categories, brands, suppliers, products, product_price_history,
locations (stores + warehouses), inventory, employees, registers, tax_rates, customers, addresses, mobile_devices,
wishlist_items, product_reviews, promotions, orders, order_items, order_status_history, payments, shipments, returns,
plus reporting views `v_product_ratings` and `v_daily_sales_by_channel`.

Regenerate the seed after changing the generator:

```bash
node Database/seed-generator/generate-seed.mjs
```
