-- =====================================================================
-- Harbor & Pine Co. (demo) - shopping-behavior analytics
-- Behavioral events from EcomAnalyticsLib (web today; app and POS later), kept in their own
-- schema, apart from the operational `shop` tables. Safe to run more than once.
--
-- Design rules (see the analytics design doc):
--  * No personal data here. Customers appear only as shop.customers.customer_id; names, emails,
--    phones and addresses stay in `shop`. Free text (search queries) is scrubbed before it arrives.
--  * Facts are append-only and deduplicated by event_id.
--  * No foreign keys on the fact tables: events are validated at the edge, and a stray id from a
--    client must never make a whole batch fail. Views join to `shop` for names.
--
-- Apply to an existing database (init scripts only run on a fresh volume):
--   docker exec -i ecommerce-demo-db psql -U ecommerce -d ecommerce_demo < EcommerceDIL/Database/03_analytics.sql
-- =====================================================================

CREATE SCHEMA IF NOT EXISTS analytics;

-- One visit. A session ends after 30 minutes of inactivity or when a new campaign starts.
CREATE TABLE IF NOT EXISTS analytics.web_session (
    session_id      UUID PRIMARY KEY,
    anonymous_id    UUID NOT NULL,
    customer_id     INT,                                  -- NULL until the visitor signs in (then backfilled)
    channel         shop.sales_channel NOT NULL,
    started_at      TIMESTAMPTZ NOT NULL,
    last_seen_at    TIMESTAMPTZ NOT NULL,
    landing_path    VARCHAR(300),
    referrer_host   VARCHAR(100),
    utm_source      VARCHAR(100),
    utm_medium      VARCHAR(100),
    utm_campaign    VARCHAR(100),
    device_type     VARCHAR(10),
    sale_opt_out    BOOLEAN NOT NULL DEFAULT FALSE,       -- opted out of sale/sharing (incl. Global Privacy Control)
    event_count     INT NOT NULL DEFAULT 0,
    converted       BOOLEAN NOT NULL DEFAULT FALSE        -- placed an order during the session
);
CREATE INDEX IF NOT EXISTS ix_session_anonymous ON analytics.web_session(anonymous_id);
CREATE INDEX IF NOT EXISTS ix_session_customer  ON analytics.web_session(customer_id) WHERE customer_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_session_started   ON analytics.web_session(started_at);

-- One behavioral event (fact_event). `properties` holds the event-specific payload as sent.
CREATE TABLE IF NOT EXISTS analytics.event (
    event_id        UUID PRIMARY KEY,
    schema_version  SMALLINT NOT NULL,
    event_type      VARCHAR(40) NOT NULL,
    occurred_at     TIMESTAMPTZ NOT NULL,                 -- client clock
    received_at     TIMESTAMPTZ NOT NULL DEFAULT now(),   -- server clock
    anonymous_id    UUID NOT NULL,
    session_id      UUID NOT NULL,
    customer_id     INT,
    channel         shop.sales_channel NOT NULL,
    product_id      INT,                                  -- set for single-product events
    path            VARCHAR(300),
    device_type     VARCHAR(10),
    sale_opt_out    BOOLEAN NOT NULL DEFAULT FALSE,
    properties      JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS ix_event_type_time ON analytics.event(event_type, occurred_at);
CREATE INDEX IF NOT EXISTS ix_event_session   ON analytics.event(session_id);
CREATE INDEX IF NOT EXISTS ix_event_anonymous ON analytics.event(anonymous_id);
CREATE INDEX IF NOT EXISTS ix_event_customer  ON analytics.event(customer_id) WHERE customer_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_event_product   ON analytics.event(product_id) WHERE product_id IS NOT NULL;

-- One search (fact_search): what shoppers looked for and whether the catalog had it.
CREATE TABLE IF NOT EXISTS analytics.search (
    event_id         UUID PRIMARY KEY,
    session_id       UUID NOT NULL,
    anonymous_id     UUID NOT NULL,
    customer_id      INT,
    occurred_at      TIMESTAMPTZ NOT NULL,
    query_text       VARCHAR(200) NOT NULL,               -- scrubbed of emails, phone numbers, long numbers, addresses
    normalized_query VARCHAR(200) NOT NULL,
    result_count     INT NOT NULL,
    filters          JSONB NOT NULL DEFAULT '{}'::jsonb,
    sort             VARCHAR(40)
);
CREATE INDEX IF NOT EXISTS ix_search_zero_results ON analytics.search(normalized_query) WHERE result_count = 0;
CREATE INDEX IF NOT EXISTS ix_search_time         ON analytics.search(occurred_at);

-- Cross-channel identity resolution: which identifiers belong to which customer.
-- Today: the web tracker's anonymous cookie id. Later: device ids, POS card tokens, loyalty ids.
CREATE TABLE IF NOT EXISTS analytics.identity_link (
    identifier_type  VARCHAR(20) NOT NULL,                -- anon_cookie, device_id, pos_card_token, loyalty_id
    identifier_value VARCHAR(100) NOT NULL,
    customer_id      INT NOT NULL,
    first_seen_at    TIMESTAMPTZ NOT NULL,
    last_seen_at     TIMESTAMPTZ NOT NULL,
    match_confidence NUMERIC(3,2) NOT NULL DEFAULT 1.00,  -- 1.00 = deterministic (signed in)
    PRIMARY KEY (identifier_type, identifier_value)
);
CREATE INDEX IF NOT EXISTS ix_identity_customer ON analytics.identity_link(customer_id);

-- ---------------------------------------------------------------------
-- Reporting views
-- ---------------------------------------------------------------------

-- Demand the catalog is not meeting: searches that returned nothing.
CREATE OR REPLACE VIEW analytics.v_zero_result_searches AS
SELECT normalized_query,
       count(*)                   AS searches,
       count(DISTINCT session_id) AS sessions,
       min(occurred_at)           AS first_searched_at,
       max(occurred_at)           AS last_searched_at
FROM analytics.search
WHERE result_count = 0
GROUP BY normalized_query;

-- Per product: sessions that viewed it, added it to the cart and bought it.
CREATE OR REPLACE VIEW analytics.v_product_funnel AS
WITH views AS (
    SELECT product_id, count(*) AS views, count(DISTINCT session_id) AS view_sessions
    FROM analytics.event WHERE event_type = 'product_view' AND product_id IS NOT NULL GROUP BY product_id
), adds AS (
    SELECT product_id, sum((properties->>'quantity')::int) AS units_added, count(DISTINCT session_id) AS add_sessions
    FROM analytics.event WHERE event_type = 'add_to_cart' AND product_id IS NOT NULL GROUP BY product_id
), purchases AS (
    SELECT (line->>'productId')::int AS product_id,
           sum((line->>'quantity')::int) AS units_purchased,
           count(DISTINCT e.session_id)  AS purchase_sessions
    FROM analytics.event e
    CROSS JOIN LATERAL jsonb_array_elements(e.properties->'items') AS line
    WHERE e.event_type = 'order_completed'
    GROUP BY 1
)
SELECT p.product_id, p.sku, p.name AS product_name,
       coalesce(v.views, 0)             AS views,
       coalesce(v.view_sessions, 0)     AS view_sessions,
       coalesce(a.add_sessions, 0)      AS add_sessions,
       coalesce(a.units_added, 0)       AS units_added,
       coalesce(pu.purchase_sessions, 0) AS purchase_sessions,
       coalesce(pu.units_purchased, 0)  AS units_purchased,
       round(coalesce(a.add_sessions, 0)::numeric / nullif(v.view_sessions, 0), 3)       AS view_to_cart_rate,
       round(coalesce(pu.purchase_sessions, 0)::numeric / nullif(a.add_sessions, 0), 3)  AS cart_to_purchase_rate
FROM shop.products p
LEFT JOIN views v      ON v.product_id = p.product_id
LEFT JOIN adds a       ON a.product_id = p.product_id
LEFT JOIN purchases pu ON pu.product_id = p.product_id
WHERE v.product_id IS NOT NULL OR a.product_id IS NOT NULL OR pu.product_id IS NOT NULL;

-- Sessions that put something in the cart and did not order. `is_abandoned` once idle for 30 minutes.
CREATE OR REPLACE VIEW analytics.v_cart_abandonment AS
SELECT s.session_id, s.customer_id, s.started_at, s.last_seen_at, s.device_type,
       c.add_events, c.remove_events, c.last_cart_value, c.last_cart_item_count,
       s.last_seen_at < now() - interval '30 minutes' AS is_abandoned
FROM analytics.web_session s
CROSS JOIN LATERAL (
    SELECT count(*) FILTER (WHERE e.event_type = 'add_to_cart')      AS add_events,
           count(*) FILTER (WHERE e.event_type = 'remove_from_cart') AS remove_events,
           (array_agg((e.properties->>'cartValue')::numeric ORDER BY e.occurred_at DESC)
               FILTER (WHERE e.properties ? 'cartValue'))[1]             AS last_cart_value,
           (array_agg((e.properties->>'cartItemCount')::int ORDER BY e.occurred_at DESC)
               FILTER (WHERE e.properties ? 'cartItemCount'))[1]         AS last_cart_item_count
    FROM analytics.event e
    WHERE e.session_id = s.session_id
) c
WHERE c.add_events > 0 AND NOT s.converted;
