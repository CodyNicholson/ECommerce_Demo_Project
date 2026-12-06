package com.harborpine.dil.model

import tools.jackson.databind.JsonNode
import java.math.BigDecimal
import java.time.LocalDate
import java.time.OffsetDateTime
import java.util.UUID

// Behavioral analytics: the event envelope written by EcomAnalyticsLib (schema version 1) and the
// report rows served back. Names and emails never appear here: customers are internal ids only.

data class AnalyticsBatchRequest(
    val events: List<AnalyticsEventDto>,
)

data class AnalyticsEventDto(
    val eventId: UUID,
    val schemaVersion: Int,
    val type: String,
    val occurredAt: OffsetDateTime,
    val anonymousId: UUID,
    val sessionId: UUID,
    /** Set by the receiving web server from its own session, never taken from the browser. */
    val customerId: Int?,
    val channel: String,
    val context: AnalyticsContextDto,
    val consent: AnalyticsConsentDto,
    /** Event-specific payload, stored as JSONB. Validated by the edge server (EcomAnalyticsLib's validateBatch). */
    val properties: JsonNode,
)

data class AnalyticsContextDto(
    val path: String,
    val referrerHost: String?,
    val landingPath: String?,
    val utm: UtmDto?,
    val deviceType: String,
    val viewport: String?,
)

data class UtmDto(
    val source: String? = null,
    val medium: String? = null,
    val campaign: String? = null,
    val term: String? = null,
    val content: String? = null,
)

data class AnalyticsConsentDto(
    val analytics: Boolean,
    val saleOptOut: Boolean,
)

data class AnalyticsIngestResult(
    val received: Int,
    val stored: Int,
    val duplicates: Int,
)

// ---------------------------------------------------------------- Reports
data class ZeroResultSearchDto(
    val normalizedQuery: String,
    val searches: Long,
    val sessions: Long,
    val firstSearchedAt: OffsetDateTime,
    val lastSearchedAt: OffsetDateTime,
)

data class ProductFunnelDto(
    val productId: Int,
    val sku: String,
    val productName: String,
    val views: Long,
    val viewSessions: Long,
    val addSessions: Long,
    val unitsAdded: Long,
    val purchaseSessions: Long,
    val unitsPurchased: Long,
    val viewToCartRate: BigDecimal?,
    val cartToPurchaseRate: BigDecimal?,
)

data class CartAbandonmentDto(
    val sessionId: UUID,
    val customerId: Int?,
    val startedAt: OffsetDateTime,
    val lastSeenAt: OffsetDateTime,
    val deviceType: String?,
    val addEvents: Long,
    val removeEvents: Long,
    val lastCartValue: BigDecimal?,
    val lastCartItemCount: Int?,
    val isAbandoned: Boolean,
)

// ---------------------------------------------------------------- Dashboard overview
// Aggregates only: no customer ids, so the dashboard can be shown on the public demo.

data class AnalyticsOverviewDto(
    val days: Int,
    val from: OffsetDateTime,
    val to: OffsetDateTime,
    val totals: OverviewTotalsDto,
    val funnel: List<FunnelStepDto>,
    val daily: List<DailyPointDto>,
    val devices: List<DeviceShareDto>,
    val topSearches: List<SearchTermDto>,
    val zeroResultSearches: List<SearchTermDto>,
    val topProducts: List<ProductPerformanceDto>,
    val abandonedCarts: AbandonedCartsDto,
)

data class OverviewTotalsDto(
    val sessions: Long,
    val visitors: Long,
    val signedInSessions: Long,
    val pageViews: Long,
    val productViews: Long,
    val searches: Long,
    val zeroResultSearches: Long,
    val orders: Long,
    val revenue: BigDecimal,
    val averageOrderValue: BigDecimal?,
    /** Sessions with an order / all sessions. */
    val conversionRate: BigDecimal?,
    val saleOptOutSessions: Long,
)

data class FunnelStepDto(val step: String, val label: String, val sessions: Long)

data class DailyPointDto(val day: LocalDate, val sessions: Long, val orders: Long, val revenue: BigDecimal)

data class DeviceShareDto(val deviceType: String, val sessions: Long)

data class SearchTermDto(val query: String, val searches: Long, val avgResults: BigDecimal, val zeroResultSearches: Long)

data class ProductPerformanceDto(
    val productId: Int,
    val productName: String,
    val sku: String,
    val viewSessions: Long,
    val addSessions: Long,
    val purchaseSessions: Long,
    val unitsPurchased: Long,
    val revenue: BigDecimal,
)

data class AbandonedCartsDto(
    val cartSessions: Long,
    val abandoned: Long,
    val abandonedValue: BigDecimal,
    val active: Long,
    /** Abandoned / sessions that added to the cart. */
    val abandonmentRate: BigDecimal?,
    val recent: List<AbandonedCartDto>,
)

data class AbandonedCartDto(val lastSeenAt: OffsetDateTime, val deviceType: String?, val items: Int?, val cartValue: BigDecimal?)
