-- =====================================================================
-- Harbor & Pine Co. (demo) - synthetic shopping-behavior history for the analytics dashboard
--
-- Generates ~2,600 web sessions over the 90 days before the script runs: page views, searches
-- (including searches the catalog has no results for), product views, cart adds and removes,
-- checkouts and orders, shaped like what EcomAnalyticsLib sends. Repeatable (fixed random seed)
-- and safe to run more than once: it does nothing if the demo sessions are already there.
--
-- Every synthetic row is easy to find and remove: its anonymous_id starts with 'd0000001-' and its
-- session_id with 'd0000000-'. To regenerate the history so it ends today:
--   DELETE FROM analytics.search      WHERE anonymous_id::text LIKE 'd0000001-%';
--   DELETE FROM analytics.event       WHERE anonymous_id::text LIKE 'd0000001-%';
--   DELETE FROM analytics.web_session WHERE anonymous_id::text LIKE 'd0000001-%';
-- then run this file again.
--
-- Apply to an existing database (init scripts only run on a fresh volume):
--   docker exec -i ecommerce-demo-db psql -U ecommerce -d ecommerce_demo < EcommerceDIL/Database/05_analytics_demo_data.sql
-- =====================================================================

CREATE OR REPLACE FUNCTION pg_temp.demo_event(
    p_session INT, p_seq INT, p_type TEXT, p_at TIMESTAMPTZ, p_anon UUID, p_sid UUID, p_customer INT,
    p_product INT, p_path TEXT, p_device TEXT, p_opt_out BOOLEAN, p_props JSONB
) RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE
    v_id UUID := ('d1' || lpad(to_hex(p_session), 6, '0') || '-0000-4000-8000-' || lpad(to_hex(p_seq), 12, '0'))::uuid;
BEGIN
    INSERT INTO analytics.event (event_id, schema_version, event_type, occurred_at, received_at, anonymous_id, session_id,
                                 customer_id, channel, product_id, path, device_type, sale_opt_out, properties)
    VALUES (v_id, 1, p_type, p_at, p_at, p_anon, p_sid, p_customer, 'WEB', p_product, p_path, p_device, p_opt_out, p_props)
    ON CONFLICT (event_id) DO NOTHING;
    RETURN v_id;
END $$;

DO $$
DECLARE
    sessions_to_make CONSTANT INT := 2600;
    visitor_pool     CONSTANT INT := 1700;
    -- What shoppers type. The catalog has nothing for some of these: they become zero-result searches.
    queries TEXT[] := ARRAY[
        'headphones', 'headphones', 'headphones', 'earbuds', 'earbuds', 'speaker', 'speaker', 'smart plug', 'thermostat',
        'keyboard', 'keyboard', 'monitor', 'monitor', 'mouse', 'webcam', 'drone', 'camera', 'camera', 'cookware',
        'doorbell', 'security camera', 'docking station', 'sling bag',
        'gift card', 'gift card', 'gift card', 'hammock', 'hammock', 'kayak paddle', 'dog bed', 'dog bed',
        'standing desk', 'standing desk', 'record player', 'air fryer', 'air fryer', 'air fryer', 'heated blanket'
    ];
    product_ids INT[];
    product_prices NUMERIC[];
    product_list_prices NUMERIC[];
    product_slugs TEXT[];
    customer_ids INT[];
    n_products INT;

    i INT; seq INT; v INT; k INT; idx INT; qty INT;
    sid UUID; anon UUID; cust INT; device TEXT; opt_out BOOLEAN;
    t TIMESTAMPTZ; started TIMESTAMPTZ;
    landing TEXT; ref_host TEXT; utm_src TEXT; utm_med TEXT; utm_camp TEXT;
    q TEXT; result_count INT; ev UUID;
    viewed INT[]; cart_products INT[]; cart_qty INT[]; cart_prices NUMERIC[];
    cart_value NUMERIC; cart_count INT; converted BOOLEAN; events INT;
    items JSONB; subtotal NUMERIC; shipping NUMERIC; fulfillment TEXT; payment TEXT; store INT;
BEGIN
    IF EXISTS (SELECT 1 FROM analytics.web_session WHERE anonymous_id::text LIKE 'd0000001-%') THEN
        RAISE NOTICE 'Synthetic analytics history already present; nothing to do.';
        RETURN;
    END IF;

    PERFORM setseed(0.4242);

    -- Products in a fixed shuffled order, so popularity (skewed to the front) isn't just "lowest id".
    SELECT array_agg(product_id ORDER BY md5(product_id::text)),
           array_agg(coalesce(sale_price, list_price) ORDER BY md5(product_id::text)),
           array_agg(list_price ORDER BY md5(product_id::text)),
           array_agg(slug ORDER BY md5(product_id::text))
      INTO product_ids, product_prices, product_list_prices, product_slugs
      FROM shop.products WHERE is_active;
    n_products := array_length(product_ids, 1);
    SELECT array_agg(customer_id ORDER BY customer_id) INTO customer_ids FROM shop.customers;

    FOR i IN 1..sessions_to_make LOOP
        -- Visitors come back: the same visitor (and device, sign-in, privacy choice) across sessions.
        v := 1 + floor(power(random(), 1.3) * visitor_pool)::int;
        anon := ('d0000001-0000-4000-8000-' || lpad(to_hex(v), 12, '0'))::uuid;
        sid := ('d0000000-0000-4000-8000-' || lpad(to_hex(i), 12, '0'))::uuid;
        device := CASE WHEN v % 20 < 11 THEN 'mobile' WHEN v % 20 < 18 THEN 'desktop' ELSE 'tablet' END;
        opt_out := v % 17 = 0;
        cust := CASE WHEN v % 10 < 3 THEN customer_ids[1 + (v * 7) % array_length(customer_ids, 1)] END;

        -- Traffic grows toward today; weekends a little busier.
        started := now() - (90 * (1 - sqrt(random()))) * interval '1 day' - interval '45 minutes';
        IF extract(isodow FROM started) >= 6 AND random() < 0.25 THEN
            started := started - interval '1 day';
        END IF;
        t := started;

        utm_src := NULL; utm_med := NULL; utm_camp := NULL; ref_host := NULL;
        CASE
            WHEN random() < 0.22 THEN utm_src := 'newsletter'; utm_med := 'email'; utm_camp := 'weekly-deals';
            WHEN random() < 0.20 THEN utm_src := 'google'; utm_med := 'cpc'; utm_camp := 'holiday-tech'; ref_host := 'www.google.com';
            WHEN random() < 0.30 THEN ref_host := (ARRAY['www.google.com', 'www.bing.com', 'duckduckgo.com', 'www.instagram.com'])[1 + floor(random() * 4)::int];
            ELSE NULL;
        END CASE;
        landing := CASE WHEN random() < 0.55 THEN '/' WHEN random() < 0.6 THEN '/products' ELSE '/products/' || product_slugs[1 + floor(power(random(), 2) * n_products)::int] END;

        seq := 0; events := 0; converted := FALSE;
        viewed := '{}'; cart_products := '{}'; cart_qty := '{}'; cart_prices := '{}'; cart_value := 0; cart_count := 0;

        seq := seq + 1; PERFORM pg_temp.demo_event(i, seq, 'session_start', t, anon, sid, cust, NULL, landing, device, opt_out, jsonb_build_object('landingPath', landing));
        seq := seq + 1; PERFORM pg_temp.demo_event(i, seq, 'page_view', t, anon, sid, cust, NULL, landing, device, opt_out, '{}');

        -- Search
        IF random() < 0.42 THEN
            q := queries[1 + floor(random() * array_length(queries, 1))::int];
            SELECT count(*) INTO result_count FROM shop.products WHERE is_active AND name ILIKE '%' || q || '%';
            t := t + (10 + random() * 40) * interval '1 second';
            seq := seq + 1;
            ev := pg_temp.demo_event(i, seq, 'search', t, anon, sid, cust, NULL, '/products', device, opt_out,
                                     jsonb_build_object('query', q, 'resultCount', result_count, 'page', 1));
            INSERT INTO analytics.search (event_id, session_id, anonymous_id, customer_id, occurred_at, query_text, normalized_query, result_count)
            VALUES (ev, sid, anon, cust, t, q, q, result_count) ON CONFLICT DO NOTHING;
            seq := seq + 1; PERFORM pg_temp.demo_event(i, seq, 'page_view', t, anon, sid, cust, NULL, '/products', device, opt_out, '{}');
            IF result_count = 0 AND random() < 0.7 THEN
                -- Nothing found: most of these visitors leave.
                INSERT INTO analytics.web_session (session_id, anonymous_id, customer_id, channel, started_at, last_seen_at, landing_path, referrer_host,
                                                   utm_source, utm_medium, utm_campaign, device_type, sale_opt_out, event_count, converted)
                VALUES (sid, anon, cust, 'WEB', started, t, landing, ref_host, utm_src, utm_med, utm_camp, device, opt_out, seq, FALSE)
                ON CONFLICT DO NOTHING;
                CONTINUE;
            END IF;
        END IF;

        -- Product views (1-4), popular products more often
        IF random() < 0.72 THEN
            FOR k IN 1..(1 + floor(power(random(), 1.6) * 4)::int) LOOP
                idx := 1 + floor(power(random(), 1.6) * n_products)::int;
                t := t + (20 + random() * 100) * interval '1 second';
                seq := seq + 1; PERFORM pg_temp.demo_event(i, seq, 'page_view', t, anon, sid, cust, NULL, '/products/' || product_slugs[idx], device, opt_out, '{}');
                seq := seq + 1; PERFORM pg_temp.demo_event(i, seq, 'product_view', t, anon, sid, cust, product_ids[idx], '/products/' || product_slugs[idx], device, opt_out,
                    jsonb_build_object('productId', product_ids[idx], 'price', product_prices[idx], 'listPrice', product_list_prices[idx],
                                       'inStockOnline', random() < 0.93, 'storesWithStock', floor(random() * 6)::int));
                viewed := viewed || idx;

                -- Add to cart
                IF random() < 0.24 THEN
                    qty := CASE WHEN random() < 0.85 THEN 1 ELSE 2 END;
                    cart_products := cart_products || idx; cart_qty := cart_qty || qty; cart_prices := cart_prices || product_prices[idx];
                    cart_value := cart_value + qty * product_prices[idx]; cart_count := cart_count + qty;
                    t := t + (5 + random() * 30) * interval '1 second';
                    seq := seq + 1; PERFORM pg_temp.demo_event(i, seq, 'add_to_cart', t, anon, sid, cust, product_ids[idx], '/products/' || product_slugs[idx], device, opt_out,
                        jsonb_build_object('productId', product_ids[idx], 'price', product_prices[idx], 'quantity', qty,
                                           'cartValue', cart_value, 'cartItemCount', cart_count));
                END IF;
            END LOOP;
        END IF;

        IF cart_count > 0 THEN
            t := t + (30 + random() * 120) * interval '1 second';
            items := (SELECT jsonb_agg(jsonb_build_object('productId', product_ids[cart_products[n]], 'quantity', cart_qty[n], 'price', cart_prices[n]))
                      FROM generate_series(1, array_length(cart_products, 1)) n);
            seq := seq + 1; PERFORM pg_temp.demo_event(i, seq, 'page_view', t, anon, sid, cust, NULL, '/cart', device, opt_out, '{}');
            seq := seq + 1; PERFORM pg_temp.demo_event(i, seq, 'cart_view', t, anon, sid, cust, NULL, '/cart', device, opt_out,
                jsonb_build_object('items', items, 'cartValue', cart_value, 'itemCount', cart_count));

            -- Second thoughts: drop the last item now and then.
            IF array_length(cart_products, 1) > 1 AND random() < 0.15 THEN
                k := array_length(cart_products, 1);
                cart_value := cart_value - cart_qty[k] * cart_prices[k]; cart_count := cart_count - cart_qty[k];
                t := t + (5 + random() * 20) * interval '1 second';
                seq := seq + 1; PERFORM pg_temp.demo_event(i, seq, 'remove_from_cart', t, anon, sid, cust, product_ids[cart_products[k]], '/cart', device, opt_out,
                    jsonb_build_object('productId', product_ids[cart_products[k]], 'price', cart_prices[k], 'quantity', cart_qty[k],
                                       'cartValue', cart_value, 'cartItemCount', cart_count));
                cart_products := cart_products[1:k - 1]; cart_qty := cart_qty[1:k - 1]; cart_prices := cart_prices[1:k - 1];
                items := (SELECT jsonb_agg(jsonb_build_object('productId', product_ids[cart_products[n]], 'quantity', cart_qty[n], 'price', cart_prices[n]))
                          FROM generate_series(1, array_length(cart_products, 1)) n);
            END IF;

            -- Checkout: signed-in shoppers only (the storefront requires it)
            IF random() < 0.55 THEN
                t := t + (20 + random() * 60) * interval '1 second';
                seq := seq + 1; PERFORM pg_temp.demo_event(i, seq, 'page_view', t, anon, sid, cust, NULL, '/checkout', device, opt_out, '{}');
                seq := seq + 1; PERFORM pg_temp.demo_event(i, seq, 'checkout_start', t, anon, sid, cust, NULL, '/checkout', device, opt_out,
                    jsonb_build_object('items', items, 'cartValue', cart_value, 'itemCount', cart_count));
                fulfillment := CASE WHEN random() < 0.7 THEN 'SHIP_TO_HOME' ELSE 'BUY_ONLINE_PICKUP_IN_STORE' END;
                store := CASE WHEN fulfillment = 'BUY_ONLINE_PICKUP_IN_STORE' THEN 1 + floor(random() * 5)::int END;
                payment := (ARRAY['CREDIT_CARD', 'CREDIT_CARD', 'CREDIT_CARD', 'DEBIT_CARD', 'PAYPAL', 'APPLE_PAY', 'GOOGLE_PAY'])[1 + floor(random() * 7)::int];
                t := t + (15 + random() * 40) * interval '1 second';
                seq := seq + 1; PERFORM pg_temp.demo_event(i, seq, 'fulfillment_selected', t, anon, sid, cust, NULL, '/checkout', device, opt_out,
                    jsonb_strip_nulls(jsonb_build_object('fulfillmentType', fulfillment, 'pickupStoreId', store)));
                seq := seq + 1; PERFORM pg_temp.demo_event(i, seq, 'payment_method_selected', t, anon, sid, cust, NULL, '/checkout', device, opt_out,
                    jsonb_build_object('paymentMethod', payment));

                IF random() < 0.68 THEN
                    -- Ordering requires an account: an anonymous shopper signs in first.
                    IF cust IS NULL THEN
                        cust := customer_ids[1 + (v * 13) % array_length(customer_ids, 1)];
                        seq := seq + 1; PERFORM pg_temp.demo_event(i, seq, 'identify', t, anon, sid, cust, NULL, '/account/login', device, opt_out,
                            jsonb_build_object('customerId', cust));
                    END IF;
                    subtotal := cart_value;
                    shipping := CASE WHEN fulfillment = 'SHIP_TO_HOME' AND subtotal < 75 THEN 7.99 ELSE 0 END;
                    items := (SELECT jsonb_agg(jsonb_build_object('productId', product_ids[cart_products[n]], 'quantity', cart_qty[n],
                                                                  'unitListPrice', product_list_prices[cart_products[n]], 'unitPaidPrice', cart_prices[n],
                                                                  'discountAmount', (product_list_prices[cart_products[n]] - cart_prices[n]) * cart_qty[n]))
                              FROM generate_series(1, array_length(cart_products, 1)) n);
                    t := t + (40 + random() * 90) * interval '1 second';
                    seq := seq + 1; PERFORM pg_temp.demo_event(i, seq, 'order_completed', t, anon, sid, cust, NULL, '/checkout', device, opt_out,
                        jsonb_strip_nulls(jsonb_build_object(
                            'orderNumber', 'DEMO-' || lpad(i::text, 6, '0'), 'items', items, 'subtotal', subtotal, 'discount', 0,
                            'shipping', shipping, 'total', subtotal + shipping, 'fulfillmentType', fulfillment, 'pickupStoreId', store,
                            'paymentMethod', payment, 'currency', 'USD')));
                    seq := seq + 1; PERFORM pg_temp.demo_event(i, seq, 'page_view', t, anon, sid, cust, NULL, '/orders/confirmation', device, opt_out, '{}');
                    converted := TRUE;
                END IF;
            END IF;
        END IF;

        INSERT INTO analytics.web_session (session_id, anonymous_id, customer_id, channel, started_at, last_seen_at, landing_path, referrer_host,
                                           utm_source, utm_medium, utm_campaign, device_type, sale_opt_out, event_count, converted)
        VALUES (sid, anon, cust, 'WEB', started, t, landing, ref_host, utm_src, utm_med, utm_camp, device, opt_out, seq, converted)
        ON CONFLICT DO NOTHING;
    END LOOP;

    -- Anonymous visitors who later signed in are linked to their customer, as the live pipeline does.
    INSERT INTO analytics.identity_link (identifier_type, identifier_value, customer_id, first_seen_at, last_seen_at)
    SELECT 'anon_cookie', anonymous_id::text, (array_agg(customer_id ORDER BY occurred_at DESC))[1], min(occurred_at), max(occurred_at)
    FROM analytics.event
    WHERE anonymous_id::text LIKE 'd0000001-%' AND customer_id IS NOT NULL
    GROUP BY anonymous_id
    ON CONFLICT DO NOTHING;

    RAISE NOTICE 'Synthetic analytics history created: % sessions.', sessions_to_make;
END $$;
