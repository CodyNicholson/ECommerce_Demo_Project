-- =====================================================================
-- Harbor & Pine Co. (demo) - E-commerce relational schema
-- Three points of sale share one database: WEB, MOBILE and IN_STORE.
-- =====================================================================

DROP SCHEMA IF EXISTS shop CASCADE;
CREATE SCHEMA shop;
SET search_path TO shop;

-- ---------------------------------------------------------------------
-- Enumerations
-- ---------------------------------------------------------------------
CREATE TYPE sales_channel   AS ENUM ('WEB', 'MOBILE', 'IN_STORE');
CREATE TYPE order_status    AS ENUM ('PENDING', 'PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'COMPLETED', 'CANCELLED', 'REFUNDED', 'PARTIALLY_REFUNDED');
CREATE TYPE fulfillment_type AS ENUM ('SHIP_TO_HOME', 'BUY_ONLINE_PICKUP_IN_STORE', 'IN_STORE_PURCHASE');
CREATE TYPE payment_method  AS ENUM ('CREDIT_CARD', 'DEBIT_CARD', 'CASH', 'PAYPAL', 'APPLE_PAY', 'GOOGLE_PAY', 'GIFT_CARD');
CREATE TYPE payment_status  AS ENUM ('AUTHORIZED', 'CAPTURED', 'DECLINED', 'REFUNDED', 'VOIDED');
CREATE TYPE shipment_status AS ENUM ('LABEL_CREATED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'RETURNED_TO_SENDER');
CREATE TYPE location_type   AS ENUM ('STORE', 'WAREHOUSE');
CREATE TYPE loyalty_tier    AS ENUM ('BRONZE', 'SILVER', 'GOLD', 'PLATINUM');
CREATE TYPE discount_type   AS ENUM ('PERCENT', 'FIXED_AMOUNT', 'FREE_SHIPPING');
CREATE TYPE device_platform AS ENUM ('IOS', 'ANDROID');
CREATE TYPE employee_role   AS ENUM ('STORE_MANAGER', 'ASSISTANT_MANAGER', 'SALES_ASSOCIATE', 'CASHIER', 'STOCK_ASSOCIATE');
CREATE TYPE return_reason   AS ENUM ('DAMAGED', 'WRONG_ITEM', 'NOT_AS_DESCRIBED', 'NO_LONGER_NEEDED', 'SIZE_OR_FIT', 'FOUND_BETTER_PRICE');

-- ---------------------------------------------------------------------
-- Catalog
-- ---------------------------------------------------------------------
CREATE TABLE categories (
    category_id   SERIAL PRIMARY KEY,
    parent_id     INT REFERENCES categories(category_id),
    name          VARCHAR(100) NOT NULL,
    slug          VARCHAR(120) NOT NULL UNIQUE,
    description   TEXT,
    display_order INT NOT NULL DEFAULT 0
);

CREATE TABLE brands (
    brand_id    SERIAL PRIMARY KEY,
    name        VARCHAR(100) NOT NULL UNIQUE,
    country     VARCHAR(60),
    website     VARCHAR(200)
);

CREATE TABLE suppliers (
    supplier_id   SERIAL PRIMARY KEY,
    name          VARCHAR(150) NOT NULL,
    contact_email VARCHAR(200),
    phone         VARCHAR(30),
    lead_time_days INT NOT NULL DEFAULT 7
);

CREATE TABLE products (
    product_id     SERIAL PRIMARY KEY,
    sku            VARCHAR(40)  NOT NULL UNIQUE,
    upc            VARCHAR(14)  NOT NULL UNIQUE,
    name           VARCHAR(200) NOT NULL,
    slug           VARCHAR(220) NOT NULL UNIQUE,
    short_description VARCHAR(300),
    description    TEXT,
    category_id    INT NOT NULL REFERENCES categories(category_id),
    brand_id       INT NOT NULL REFERENCES brands(brand_id),
    supplier_id    INT REFERENCES suppliers(supplier_id),
    list_price     NUMERIC(10,2) NOT NULL CHECK (list_price >= 0),
    sale_price     NUMERIC(10,2) CHECK (sale_price >= 0),
    unit_cost      NUMERIC(10,2) NOT NULL CHECK (unit_cost >= 0),
    weight_kg      NUMERIC(8,3),
    color          VARCHAR(40),
    attributes     JSONB NOT NULL DEFAULT '{}'::jsonb,
    image_url      VARCHAR(300),
    is_active      BOOLEAN NOT NULL DEFAULT TRUE,
    is_featured    BOOLEAN NOT NULL DEFAULT FALSE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_products_category ON products(category_id);
CREATE INDEX ix_products_brand    ON products(brand_id);
CREATE INDEX ix_products_fulltext ON products USING gin (to_tsvector('english', name || ' ' || coalesce(short_description, '')));

CREATE TABLE product_price_history (
    price_history_id SERIAL PRIMARY KEY,
    product_id   INT NOT NULL REFERENCES products(product_id),
    list_price   NUMERIC(10,2) NOT NULL,
    effective_from TIMESTAMPTZ NOT NULL,
    effective_to   TIMESTAMPTZ
);

-- ---------------------------------------------------------------------
-- Locations, inventory and staff
-- ---------------------------------------------------------------------
CREATE TABLE locations (
    location_id   SERIAL PRIMARY KEY,
    code          VARCHAR(20) NOT NULL UNIQUE,
    name          VARCHAR(120) NOT NULL,
    type          location_type NOT NULL,
    address_line1 VARCHAR(200) NOT NULL,
    city          VARCHAR(100) NOT NULL,
    state         CHAR(2) NOT NULL,
    postal_code   VARCHAR(10) NOT NULL,
    latitude      NUMERIC(9,6),
    longitude     NUMERIC(9,6),
    phone         VARCHAR(30),
    opening_hours VARCHAR(120),
    time_zone     VARCHAR(40) NOT NULL DEFAULT 'America/Chicago',
    opened_on     DATE,
    is_active     BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE inventory (
    product_id     INT NOT NULL REFERENCES products(product_id),
    location_id    INT NOT NULL REFERENCES locations(location_id),
    quantity_on_hand INT NOT NULL DEFAULT 0 CHECK (quantity_on_hand >= 0),
    quantity_reserved INT NOT NULL DEFAULT 0 CHECK (quantity_reserved >= 0),
    reorder_point  INT NOT NULL DEFAULT 5,
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (product_id, location_id)
);

CREATE TABLE employees (
    employee_id     SERIAL PRIMARY KEY,
    employee_number VARCHAR(12) NOT NULL UNIQUE,
    location_id     INT NOT NULL REFERENCES locations(location_id),
    first_name      VARCHAR(60) NOT NULL,
    last_name       VARCHAR(60) NOT NULL,
    email           VARCHAR(200) NOT NULL UNIQUE,
    role            employee_role NOT NULL,
    hired_on        DATE NOT NULL,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE registers (
    register_id     SERIAL PRIMARY KEY,
    location_id     INT NOT NULL REFERENCES locations(location_id),
    register_number INT NOT NULL,
    device_serial   VARCHAR(40) NOT NULL UNIQUE,
    UNIQUE (location_id, register_number)
);

CREATE TABLE tax_rates (
    state        CHAR(2) PRIMARY KEY,
    rate         NUMERIC(6,4) NOT NULL
);

-- ---------------------------------------------------------------------
-- Customers
-- ---------------------------------------------------------------------
CREATE TABLE customers (
    customer_id     SERIAL PRIMARY KEY,
    first_name      VARCHAR(60) NOT NULL,
    last_name       VARCHAR(60) NOT NULL,
    email           VARCHAR(200) NOT NULL UNIQUE,
    phone           VARCHAR(30),
    date_of_birth   DATE,
    loyalty_number  VARCHAR(16) UNIQUE,
    loyalty_tier    loyalty_tier NOT NULL DEFAULT 'BRONZE',
    loyalty_points  INT NOT NULL DEFAULT 0,
    marketing_opt_in BOOLEAN NOT NULL DEFAULT FALSE,
    home_store_id   INT REFERENCES locations(location_id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE addresses (
    address_id   SERIAL PRIMARY KEY,
    customer_id  INT NOT NULL REFERENCES customers(customer_id) ON DELETE CASCADE,
    label        VARCHAR(30) NOT NULL DEFAULT 'Home',
    recipient    VARCHAR(120) NOT NULL,
    line1        VARCHAR(200) NOT NULL,
    line2        VARCHAR(200),
    city         VARCHAR(100) NOT NULL,
    state        CHAR(2) NOT NULL,
    postal_code  VARCHAR(10) NOT NULL,
    country      CHAR(2) NOT NULL DEFAULT 'US',
    is_default   BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX ix_addresses_customer ON addresses(customer_id);

CREATE TABLE mobile_devices (
    device_id     SERIAL PRIMARY KEY,
    customer_id   INT REFERENCES customers(customer_id),
    device_uuid   UUID NOT NULL UNIQUE,
    platform      device_platform NOT NULL,
    os_version    VARCHAR(20),
    app_version   VARCHAR(20) NOT NULL,
    push_token    VARCHAR(200),
    push_enabled  BOOLEAN NOT NULL DEFAULT TRUE,
    registered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE wishlist_items (
    customer_id INT NOT NULL REFERENCES customers(customer_id) ON DELETE CASCADE,
    product_id  INT NOT NULL REFERENCES products(product_id),
    added_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (customer_id, product_id)
);

CREATE TABLE product_reviews (
    review_id    SERIAL PRIMARY KEY,
    product_id   INT NOT NULL REFERENCES products(product_id),
    customer_id  INT NOT NULL REFERENCES customers(customer_id),
    rating       SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
    title        VARCHAR(150),
    body         TEXT,
    is_verified_purchase BOOLEAN NOT NULL DEFAULT FALSE,
    helpful_votes INT NOT NULL DEFAULT 0,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (product_id, customer_id)
);
CREATE INDEX ix_reviews_product ON product_reviews(product_id);

-- ---------------------------------------------------------------------
-- Promotions
-- ---------------------------------------------------------------------
CREATE TABLE promotions (
    promotion_id   SERIAL PRIMARY KEY,
    code           VARCHAR(30) NOT NULL UNIQUE,
    description    VARCHAR(200) NOT NULL,
    discount_type  discount_type NOT NULL,
    discount_value NUMERIC(10,2) NOT NULL DEFAULT 0,
    min_subtotal   NUMERIC(10,2) NOT NULL DEFAULT 0,
    channel        sales_channel,             -- NULL = valid on every channel
    starts_at      TIMESTAMPTZ NOT NULL,
    ends_at        TIMESTAMPTZ,
    is_active      BOOLEAN NOT NULL DEFAULT TRUE
);

-- ---------------------------------------------------------------------
-- Orders (all three points of sale)
-- ---------------------------------------------------------------------
CREATE TABLE orders (
    order_id         SERIAL PRIMARY KEY,
    order_number     VARCHAR(20) NOT NULL UNIQUE,
    channel          sales_channel NOT NULL,
    status           order_status NOT NULL DEFAULT 'PENDING',
    fulfillment_type fulfillment_type NOT NULL,
    customer_id      INT REFERENCES customers(customer_id),       -- NULL = anonymous in-store sale
    location_id      INT NOT NULL REFERENCES locations(location_id), -- store of sale / pickup store / fulfilling warehouse
    register_id      INT REFERENCES registers(register_id),        -- IN_STORE only
    employee_id      INT REFERENCES employees(employee_id),        -- IN_STORE only
    device_id        INT REFERENCES mobile_devices(device_id),     -- MOBILE only
    promotion_id     INT REFERENCES promotions(promotion_id),
    ship_recipient   VARCHAR(120),
    ship_line1       VARCHAR(200),
    ship_line2       VARCHAR(200),
    ship_city        VARCHAR(100),
    ship_state       CHAR(2),
    ship_postal_code VARCHAR(10),
    subtotal         NUMERIC(12,2) NOT NULL,
    discount_total   NUMERIC(12,2) NOT NULL DEFAULT 0,
    shipping_total   NUMERIC(12,2) NOT NULL DEFAULT 0,
    tax_total        NUMERIC(12,2) NOT NULL DEFAULT 0,
    grand_total      NUMERIC(12,2) NOT NULL,
    currency         CHAR(3) NOT NULL DEFAULT 'USD',
    loyalty_points_earned INT NOT NULL DEFAULT 0,
    notes            VARCHAR(500),
    placed_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_orders_customer ON orders(customer_id, placed_at DESC);
CREATE INDEX ix_orders_channel  ON orders(channel, placed_at DESC);
CREATE INDEX ix_orders_location ON orders(location_id, placed_at DESC);

CREATE TABLE order_items (
    order_item_id  SERIAL PRIMARY KEY,
    order_id       INT NOT NULL REFERENCES orders(order_id) ON DELETE CASCADE,
    product_id     INT NOT NULL REFERENCES products(product_id),
    sku            VARCHAR(40) NOT NULL,
    product_name   VARCHAR(200) NOT NULL,
    quantity       INT NOT NULL CHECK (quantity > 0),
    unit_price     NUMERIC(10,2) NOT NULL,
    discount_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
    line_total     NUMERIC(12,2) NOT NULL
);
CREATE INDEX ix_order_items_order   ON order_items(order_id);
CREATE INDEX ix_order_items_product ON order_items(product_id);

CREATE TABLE order_status_history (
    status_history_id SERIAL PRIMARY KEY,
    order_id   INT NOT NULL REFERENCES orders(order_id) ON DELETE CASCADE,
    status     order_status NOT NULL,
    changed_at TIMESTAMPTZ NOT NULL,
    note       VARCHAR(300)
);
CREATE INDEX ix_status_history_order ON order_status_history(order_id);

CREATE TABLE payments (
    payment_id      SERIAL PRIMARY KEY,
    order_id        INT NOT NULL REFERENCES orders(order_id) ON DELETE CASCADE,
    method          payment_method NOT NULL,
    status          payment_status NOT NULL,
    amount          NUMERIC(12,2) NOT NULL,
    card_brand      VARCHAR(20),
    card_last4      CHAR(4),
    transaction_ref VARCHAR(40) NOT NULL UNIQUE,
    processed_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_payments_order ON payments(order_id);

CREATE TABLE shipments (
    shipment_id     SERIAL PRIMARY KEY,
    order_id        INT NOT NULL REFERENCES orders(order_id) ON DELETE CASCADE,
    carrier         VARCHAR(30) NOT NULL,
    service_level   VARCHAR(30) NOT NULL,
    tracking_number VARCHAR(40) NOT NULL UNIQUE,
    status          shipment_status NOT NULL,
    shipped_at      TIMESTAMPTZ,
    estimated_delivery DATE,
    delivered_at    TIMESTAMPTZ
);
CREATE INDEX ix_shipments_order ON shipments(order_id);

CREATE TABLE returns (
    return_id      SERIAL PRIMARY KEY,
    rma_number     VARCHAR(20) NOT NULL UNIQUE,
    order_id       INT NOT NULL REFERENCES orders(order_id),
    order_item_id  INT NOT NULL REFERENCES order_items(order_item_id),
    location_id    INT REFERENCES locations(location_id),  -- store where returned (NULL = mailed back)
    quantity       INT NOT NULL CHECK (quantity > 0),
    reason         return_reason NOT NULL,
    refund_amount  NUMERIC(12,2) NOT NULL,
    restocked      BOOLEAN NOT NULL DEFAULT TRUE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_returns_order ON returns(order_id);

-- ---------------------------------------------------------------------
-- Reporting views
-- ---------------------------------------------------------------------
CREATE VIEW v_product_ratings AS
SELECT p.product_id,
       COALESCE(ROUND(AVG(r.rating)::numeric, 2), 0) AS average_rating,
       COUNT(r.review_id)                              AS review_count
FROM products p
LEFT JOIN product_reviews r ON r.product_id = p.product_id
GROUP BY p.product_id;

CREATE VIEW v_daily_sales_by_channel AS
SELECT date_trunc('day', placed_at)::date AS sales_date,
       channel,
       COUNT(*)                            AS order_count,
       SUM(grand_total)                    AS revenue
FROM orders
WHERE status NOT IN ('CANCELLED')
GROUP BY 1, 2;
