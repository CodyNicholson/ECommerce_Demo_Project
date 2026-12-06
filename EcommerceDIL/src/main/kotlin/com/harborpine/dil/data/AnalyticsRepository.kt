package com.harborpine.dil.data

import com.harborpine.dil.model.AbandonedCartDto
import com.harborpine.dil.model.AbandonedCartsDto
import com.harborpine.dil.model.AnalyticsEventDto
import com.harborpine.dil.model.AnalyticsIngestResult
import com.harborpine.dil.model.AnalyticsOverviewDto
import com.harborpine.dil.model.CartAbandonmentDto
import com.harborpine.dil.model.DailyPointDto
import com.harborpine.dil.model.DeviceShareDto
import com.harborpine.dil.model.FunnelStepDto
import com.harborpine.dil.model.OverviewTotalsDto
import com.harborpine.dil.model.ProductFunnelDto
import com.harborpine.dil.model.ProductPerformanceDto
import com.harborpine.dil.model.SearchTermDto
import com.harborpine.dil.model.ZeroResultSearchDto
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import org.springframework.transaction.annotation.Transactional
import tools.jackson.databind.json.JsonMapper
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/**
 * Behavioral events in the `analytics` schema (Database/03_analytics.sql). Tables are always
 * schema-qualified: the datasource's default schema is `shop`.
 */
@Repository
class AnalyticsRepository(private val db: JdbcClient) {

    private val json: JsonMapper = JsonMapper.builder().build()

    companion object {
        private const val ANON_COOKIE = "anon_cookie"
        private val EMAIL = Regex("[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}", RegexOption.IGNORE_CASE)
        private val LONG_DIGITS = Regex("\\b\\d(?:[ -]?\\d){8,}\\b")
        private val NOT_QUERY_CHAR = Regex("[^\\p{L}\\p{N}\\[\\]\\s-]")
        private val SPACES = Regex("\\s+")

        /** Defense in depth: the edge already scrubs free text, but every channel's sender may not. */
        fun scrub(text: String): String =
            text.replace(EMAIL, "[email]").replace(LONG_DIGITS, "[number]").replace(SPACES, " ").trim().take(200)

        fun normalizeQuery(query: String): String =
            query.lowercase().replace(NOT_QUERY_CHAR, " ").replace(SPACES, " ").trim().take(200)
    }

    /**
     * Stores a batch. Duplicates (same eventId) are skipped. Events are applied in time order so an
     * `identify` backfills the anonymous events that came before it in the same batch.
     */
    @Transactional
    fun ingest(events: List<AnalyticsEventDto>): AnalyticsIngestResult {
        var stored = 0
        for (e in events.sortedBy { it.occurredAt }) {
            val customerId = e.customerId ?: linkedCustomer(e.anonymousId)
            val productId = e.properties.get("productId")?.takeIf { it.isIntegralNumber }?.asInt()
            val inserted = db.exec(
                """
                INSERT INTO analytics.event (event_id, schema_version, event_type, occurred_at, anonymous_id, session_id, customer_id,
                                             channel, product_id, path, device_type, sale_opt_out, properties)
                VALUES (:eventId, :schemaVersion, :type, :occurredAt, :anonymousId, :sessionId, :customerId,
                        CAST(:channel AS shop.sales_channel), :productId, :path, :deviceType, :saleOptOut, CAST(:properties AS jsonb))
                ON CONFLICT (event_id) DO NOTHING
                """,
                mapOf(
                    "eventId" to e.eventId,
                    "schemaVersion" to e.schemaVersion,
                    "type" to e.type,
                    "occurredAt" to e.occurredAt,
                    "anonymousId" to e.anonymousId,
                    "sessionId" to e.sessionId,
                    "customerId" to customerId,
                    "channel" to e.channel,
                    "productId" to productId,
                    "path" to e.context.path.take(300),
                    "deviceType" to e.context.deviceType.take(10),
                    "saleOptOut" to e.consent.saleOptOut,
                    "properties" to json.writeValueAsString(e.properties),
                ),
            )
            if (inserted == 0) continue
            stored++
            upsertSession(e, customerId)
            when (e.type) {
                "search" -> insertSearch(e, customerId)
                "identify" -> e.customerId?.let { linkIdentity(e, it) }
                "order_completed" -> db.exec("UPDATE analytics.web_session SET converted = TRUE WHERE session_id = :id", mapOf("id" to e.sessionId))
            }
        }
        return AnalyticsIngestResult(received = events.size, stored = stored, duplicates = events.size - stored)
    }

    private fun linkedCustomer(anonymousId: UUID): Int? = db.one(
        "SELECT customer_id FROM analytics.identity_link WHERE identifier_type = :type AND identifier_value = :value",
        mapOf("type" to ANON_COOKIE, "value" to anonymousId.toString()),
    )

    private fun upsertSession(e: AnalyticsEventDto, customerId: Int?) {
        db.exec(
            """
            INSERT INTO analytics.web_session (session_id, anonymous_id, customer_id, channel, started_at, last_seen_at, landing_path,
                                               referrer_host, utm_source, utm_medium, utm_campaign, device_type, sale_opt_out, event_count)
            VALUES (:sessionId, :anonymousId, :customerId, CAST(:channel AS shop.sales_channel), :at, :at, :landingPath,
                    :referrerHost, :utmSource, :utmMedium, :utmCampaign, :deviceType, :saleOptOut, 1)
            ON CONFLICT (session_id) DO UPDATE SET
                started_at    = LEAST(web_session.started_at, EXCLUDED.started_at),
                last_seen_at  = GREATEST(web_session.last_seen_at, EXCLUDED.last_seen_at),
                customer_id   = COALESCE(web_session.customer_id, EXCLUDED.customer_id),
                landing_path  = COALESCE(web_session.landing_path, EXCLUDED.landing_path),
                referrer_host = COALESCE(web_session.referrer_host, EXCLUDED.referrer_host),
                utm_source    = COALESCE(web_session.utm_source, EXCLUDED.utm_source),
                utm_medium    = COALESCE(web_session.utm_medium, EXCLUDED.utm_medium),
                utm_campaign  = COALESCE(web_session.utm_campaign, EXCLUDED.utm_campaign),
                sale_opt_out  = web_session.sale_opt_out OR EXCLUDED.sale_opt_out,
                event_count   = web_session.event_count + 1
            """,
            mapOf(
                "sessionId" to e.sessionId,
                "anonymousId" to e.anonymousId,
                "customerId" to customerId,
                "channel" to e.channel,
                "at" to e.occurredAt,
                "landingPath" to (e.context.landingPath ?: e.context.path).take(300),
                "referrerHost" to e.context.referrerHost?.take(100),
                "utmSource" to e.context.utm?.source?.take(100),
                "utmMedium" to e.context.utm?.medium?.take(100),
                "utmCampaign" to e.context.utm?.campaign?.take(100),
                "deviceType" to e.context.deviceType.take(10),
                "saleOptOut" to e.consent.saleOptOut,
            ),
        )
    }

    private fun insertSearch(e: AnalyticsEventDto, customerId: Int?) {
        val query = scrub(e.properties.get("query")?.asString() ?: "")
        db.exec(
            """
            INSERT INTO analytics.search (event_id, session_id, anonymous_id, customer_id, occurred_at, query_text, normalized_query,
                                          result_count, filters, sort)
            VALUES (:eventId, :sessionId, :anonymousId, :customerId, :at, :query, :normalized, :resultCount, CAST(:filters AS jsonb), :sort)
            ON CONFLICT (event_id) DO NOTHING
            """,
            mapOf(
                "eventId" to e.eventId,
                "sessionId" to e.sessionId,
                "anonymousId" to e.anonymousId,
                "customerId" to customerId,
                "at" to e.occurredAt,
                "query" to query,
                "normalized" to normalizeQuery(query),
                "resultCount" to (e.properties.get("resultCount")?.asInt() ?: 0),
                "filters" to (e.properties.get("filters")?.takeIf { it.isObject }?.let { json.writeValueAsString(it) } ?: "{}"),
                "sort" to e.properties.get("sort")?.asString()?.take(40),
            ),
        )
    }

    /** Links the anonymous cookie id to the customer and backfills that visitor's earlier anonymous activity. */
    private fun linkIdentity(e: AnalyticsEventDto, customerId: Int) {
        val params = mapOf("type" to ANON_COOKIE, "value" to e.anonymousId.toString(), "anonymousId" to e.anonymousId, "customerId" to customerId, "at" to e.occurredAt)
        db.exec(
            """
            INSERT INTO analytics.identity_link (identifier_type, identifier_value, customer_id, first_seen_at, last_seen_at)
            VALUES (:type, :value, :customerId, :at, :at)
            ON CONFLICT (identifier_type, identifier_value) DO UPDATE SET
                customer_id  = EXCLUDED.customer_id,
                last_seen_at = GREATEST(identity_link.last_seen_at, EXCLUDED.last_seen_at)
            """,
            params,
        )
        for (table in listOf("analytics.event", "analytics.web_session", "analytics.search")) {
            db.exec("UPDATE $table SET customer_id = :customerId WHERE anonymous_id = :anonymousId AND customer_id IS NULL", params)
        }
    }

    // ------------------------------------------------------------ Reports
    fun zeroResultSearches(limit: Int): List<ZeroResultSearchDto> = db.list(
        "SELECT * FROM analytics.v_zero_result_searches ORDER BY searches DESC, last_searched_at DESC LIMIT :limit",
        mapOf("limit" to limit),
    )

    fun productFunnel(limit: Int): List<ProductFunnelDto> = db.list(
        "SELECT * FROM analytics.v_product_funnel ORDER BY view_sessions DESC, add_sessions DESC, product_id LIMIT :limit",
        mapOf("limit" to limit),
    )

    fun cartAbandonment(limit: Int): List<CartAbandonmentDto> = db.list(
        "SELECT * FROM analytics.v_cart_abandonment ORDER BY last_seen_at DESC LIMIT :limit",
        mapOf("limit" to limit),
    )

    // ------------------------------------------------------------ Dashboard overview

    /**
     * Everything the analytics dashboard shows for the last [days] days (UTC, today included), in
     * aggregate only: no customer or session ids leave this method. Search terms are shown only once
     * at least [minSessions] different sessions searched for them, so one visitor's typing is never
     * shown to everyone who opens the dashboard.
     */
    fun overview(days: Int, minSessions: Int): AnalyticsOverviewDto {
        val today = LocalDate.now(ZoneOffset.UTC)
        val fromDay = today.minusDays(days - 1L)
        val from = fromDay.atStartOfDay().atOffset(ZoneOffset.UTC)
        val params = mapOf("from" to from, "fromDay" to fromDay, "toDay" to today, "minSessions" to minSessions)

        val row = db.one<OverviewRow>(
            """
            WITH s AS (SELECT * FROM analytics.web_session WHERE started_at >= :from),
                 e AS (SELECT * FROM analytics.event WHERE occurred_at >= :from),
                 q AS (SELECT * FROM analytics.search WHERE occurred_at >= :from)
            SELECT (SELECT count(*) FROM s)                                AS sessions,
                   (SELECT count(DISTINCT anonymous_id) FROM s)            AS visitors,
                   (SELECT count(*) FROM s WHERE customer_id IS NOT NULL)  AS signed_in_sessions,
                   (SELECT count(*) FROM s WHERE converted)                AS converted_sessions,
                   (SELECT count(*) FROM s WHERE sale_opt_out)             AS sale_opt_out_sessions,
                   (SELECT count(*) FROM e WHERE event_type = 'page_view')    AS page_views,
                   (SELECT count(*) FROM e WHERE event_type = 'product_view') AS product_views,
                   (SELECT count(*) FROM e WHERE event_type = 'order_completed') AS orders,
                   (SELECT coalesce(sum((properties->>'total')::numeric), 0) FROM e WHERE event_type = 'order_completed') AS revenue,
                   (SELECT count(*) FROM q)                                AS searches,
                   (SELECT count(*) FROM q WHERE result_count = 0)         AS zero_result_searches,
                   (SELECT count(DISTINCT session_id) FROM e WHERE event_type = 'product_view')    AS view_sessions,
                   (SELECT count(DISTINCT session_id) FROM e WHERE event_type = 'add_to_cart')     AS cart_sessions,
                   (SELECT count(DISTINCT session_id) FROM e WHERE event_type = 'checkout_start')  AS checkout_sessions,
                   (SELECT count(DISTINCT session_id) FROM e WHERE event_type = 'order_completed') AS order_sessions
            """,
            params,
        ) ?: error("overview query returned no row")

        val daily = db.list<DailyPointDto>(
            """
            WITH days AS (
                SELECT generate_series(CAST(:fromDay AS date), CAST(:toDay AS date), interval '1 day')::date AS day
            ), s AS (
                SELECT (started_at AT TIME ZONE 'UTC')::date AS day, count(*) AS n
                FROM analytics.web_session WHERE started_at >= :from GROUP BY 1
            ), o AS (
                SELECT (occurred_at AT TIME ZONE 'UTC')::date AS day, count(*) AS n, sum((properties->>'total')::numeric) AS revenue
                FROM analytics.event WHERE event_type = 'order_completed' AND occurred_at >= :from GROUP BY 1
            )
            SELECT d.day, coalesce(s.n, 0) AS sessions, coalesce(o.n, 0) AS orders, coalesce(o.revenue, 0) AS revenue
            FROM days d LEFT JOIN s USING (day) LEFT JOIN o USING (day)
            ORDER BY d.day
            """,
            params,
        )

        val devices = db.list<DeviceShareDto>(
            """
            SELECT coalesce(device_type, 'unknown') AS device_type, count(*) AS sessions
            FROM analytics.web_session WHERE started_at >= :from
            GROUP BY 1 ORDER BY sessions DESC, device_type
            """,
            params,
        )

        val searchTerms = """
            SELECT normalized_query AS query, count(*) AS searches, round(avg(result_count), 1) AS avg_results,
                   count(*) FILTER (WHERE result_count = 0) AS zero_result_searches
            FROM analytics.search
            WHERE occurred_at >= :from AND normalized_query <> ''
            GROUP BY normalized_query
            HAVING count(DISTINCT session_id) >= :minSessions
        """
        val topSearches = db.list<SearchTermDto>("$searchTerms ORDER BY searches DESC, query LIMIT 10", params)
        val zeroResultSearches = db.list<SearchTermDto>(
            "SELECT * FROM ($searchTerms) t WHERE zero_result_searches > 0 ORDER BY zero_result_searches DESC, query LIMIT 10",
            params,
        )

        val topProducts = db.list<ProductPerformanceDto>(
            """
            WITH v AS (
                SELECT product_id, count(DISTINCT session_id) AS n FROM analytics.event
                WHERE event_type = 'product_view' AND product_id IS NOT NULL AND occurred_at >= :from GROUP BY 1
            ), a AS (
                SELECT product_id, count(DISTINCT session_id) AS n FROM analytics.event
                WHERE event_type = 'add_to_cart' AND product_id IS NOT NULL AND occurred_at >= :from GROUP BY 1
            ), p AS (
                SELECT (line->>'productId')::int AS product_id,
                       count(DISTINCT e.session_id) AS n,
                       sum((line->>'quantity')::int) AS units,
                       sum((line->>'quantity')::int * (line->>'unitPaidPrice')::numeric) AS revenue
                FROM analytics.event e
                CROSS JOIN LATERAL jsonb_array_elements(e.properties->'items') AS line
                WHERE e.event_type = 'order_completed' AND e.occurred_at >= :from
                GROUP BY 1
            )
            SELECT pr.product_id, pr.name AS product_name, pr.sku,
                   coalesce(v.n, 0) AS view_sessions, coalesce(a.n, 0) AS add_sessions, coalesce(p.n, 0) AS purchase_sessions,
                   coalesce(p.units, 0) AS units_purchased, coalesce(p.revenue, 0) AS revenue
            FROM shop.products pr
            LEFT JOIN v ON v.product_id = pr.product_id
            LEFT JOIN a ON a.product_id = pr.product_id
            LEFT JOIN p ON p.product_id = pr.product_id
            WHERE v.product_id IS NOT NULL OR a.product_id IS NOT NULL OR p.product_id IS NOT NULL
            ORDER BY revenue DESC, view_sessions DESC, pr.product_id
            LIMIT 10
            """,
            params,
        )

        val carts = db.one<CartTotalsRow>(
            """
            SELECT count(*) FILTER (WHERE is_abandoned) AS abandoned,
                   coalesce(sum(last_cart_value) FILTER (WHERE is_abandoned), 0) AS abandoned_value,
                   count(*) FILTER (WHERE NOT is_abandoned) AS active
            FROM analytics.v_cart_abandonment WHERE started_at >= :from
            """,
            params,
        ) ?: CartTotalsRow(0, BigDecimal.ZERO, 0)
        val recentCarts = db.list<AbandonedCartDto>(
            """
            SELECT last_seen_at, device_type, last_cart_item_count AS items, last_cart_value AS cart_value
            FROM analytics.v_cart_abandonment
            WHERE is_abandoned AND started_at >= :from
            ORDER BY last_seen_at DESC LIMIT 8
            """,
            params,
        )

        return AnalyticsOverviewDto(
            days = days,
            from = from,
            to = OffsetDateTime.now(ZoneOffset.UTC),
            totals = OverviewTotalsDto(
                sessions = row.sessions,
                visitors = row.visitors,
                signedInSessions = row.signedInSessions,
                pageViews = row.pageViews,
                productViews = row.productViews,
                searches = row.searches,
                zeroResultSearches = row.zeroResultSearches,
                orders = row.orders,
                revenue = row.revenue,
                averageOrderValue = ratio(row.revenue, row.orders, 2),
                conversionRate = ratio(BigDecimal.valueOf(row.convertedSessions), row.sessions, 4),
                saleOptOutSessions = row.saleOptOutSessions,
            ),
            funnel = listOf(
                FunnelStepDto("session", "Visited", row.sessions),
                FunnelStepDto("product_view", "Viewed a product", row.viewSessions),
                FunnelStepDto("add_to_cart", "Added to cart", row.cartSessions),
                FunnelStepDto("checkout_start", "Started checkout", row.checkoutSessions),
                FunnelStepDto("order_completed", "Ordered", row.orderSessions),
            ),
            daily = daily,
            devices = devices,
            topSearches = topSearches,
            zeroResultSearches = zeroResultSearches,
            topProducts = topProducts,
            abandonedCarts = AbandonedCartsDto(
                cartSessions = row.cartSessions,
                abandoned = carts.abandoned,
                abandonedValue = carts.abandonedValue,
                active = carts.active,
                abandonmentRate = ratio(BigDecimal.valueOf(carts.abandoned), row.cartSessions, 4),
                recent = recentCarts,
            ),
        )
    }

    private fun ratio(numerator: BigDecimal, denominator: Long, scale: Int): BigDecimal? =
        if (denominator == 0L) null else numerator.divide(BigDecimal.valueOf(denominator), scale, RoundingMode.HALF_UP)
}

/** Row shapes for the overview queries. */
internal data class OverviewRow(
    val sessions: Long,
    val visitors: Long,
    val signedInSessions: Long,
    val convertedSessions: Long,
    val saleOptOutSessions: Long,
    val pageViews: Long,
    val productViews: Long,
    val orders: Long,
    val revenue: BigDecimal,
    val searches: Long,
    val zeroResultSearches: Long,
    val viewSessions: Long,
    val cartSessions: Long,
    val checkoutSessions: Long,
    val orderSessions: Long,
)

internal data class CartTotalsRow(val abandoned: Long, val abandonedValue: BigDecimal, val active: Long)
