package com.harborpine.dil.controller

import com.harborpine.dil.data.AnalyticsRepository
import com.harborpine.dil.error.ApiException
import com.harborpine.dil.model.AnalyticsBatchRequest
import com.harborpine.dil.model.AnalyticsIngestResult
import com.harborpine.dil.model.AnalyticsOverviewDto
import com.harborpine.dil.model.CartAbandonmentDto
import com.harborpine.dil.model.ProductFunnelDto
import com.harborpine.dil.model.ZeroResultSearchDto
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

/**
 * Shopping-behavior analytics, shared by every channel. The storefront's server forwards batches
 * from EcomAnalyticsLib here after validating them and setting the customer from its own session.
 * Like the rest of the DIL this is internal: it is never exposed to browsers or the internet.
 */
@RestController
@RequestMapping(ApiRoutes.ANALYTICS_V1, produces = [MediaType.APPLICATION_JSON_VALUE])
@Tag(name = "Analytics")
class AnalyticsController(private val analytics: AnalyticsRepository) {

    companion object {
        const val MAX_EVENTS_PER_BATCH = 50
        private val EVENT_TYPE = Regex("^[a-z][a-z_]{0,39}$")
        private val CHANNELS = setOf("WEB", "MOBILE", "IN_STORE")
    }

    @Operation(summary = "Ingest a batch of behavioral events (max 50). Duplicate event ids are ignored.")
    @PostMapping("/events", consumes = [MediaType.APPLICATION_JSON_VALUE])
    @ResponseStatus(HttpStatus.ACCEPTED)
    fun ingest(@RequestBody request: AnalyticsBatchRequest): AnalyticsIngestResult {
        if (request.events.size > MAX_EVENTS_PER_BATCH) throw ApiException.badRequest("At most $MAX_EVENTS_PER_BATCH events per batch")
        request.events.forEachIndexed { i, e ->
            if (e.schemaVersion != 1) throw ApiException.badRequest("events[$i].schemaVersion: unsupported version ${e.schemaVersion}")
            if (!EVENT_TYPE.matches(e.type)) throw ApiException.badRequest("events[$i].type: invalid event type")
            if (e.channel !in CHANNELS) throw ApiException.badRequest("events[$i].channel: must be one of $CHANNELS")
            if (!e.consent.analytics) throw ApiException.badRequest("events[$i].consent: analytics consent was not given")
            if (!e.properties.isObject) throw ApiException.badRequest("events[$i].properties: must be an object")
        }
        return analytics.ingest(request.events)
    }

    @Operation(summary = "Searches that returned no results, most frequent first: demand the catalog is not meeting")
    @GetMapping("/reports/zero-result-searches")
    fun zeroResultSearches(@RequestParam(defaultValue = "50") limit: Int): List<ZeroResultSearchDto> =
        analytics.zeroResultSearches(limit.coerceIn(1, 500))

    @Operation(summary = "Per-product funnel: sessions that viewed, added to cart and purchased")
    @GetMapping("/reports/product-funnel")
    fun productFunnel(@RequestParam(defaultValue = "50") limit: Int): List<ProductFunnelDto> =
        analytics.productFunnel(limit.coerceIn(1, 500))

    @Operation(summary = "Sessions that added to the cart without ordering (abandoned once idle for 30 minutes)")
    @GetMapping("/reports/cart-abandonment")
    fun cartAbandonment(@RequestParam(defaultValue = "50") limit: Int): List<CartAbandonmentDto> =
        analytics.cartAbandonment(limit.coerceIn(1, 500))

    @Operation(
        summary = "Dashboard overview for the last N days: totals, funnel, daily series, devices, searches, products, abandoned carts",
        description = "Aggregates only (no customer or session ids), so the storefront can show it to staff on the public demo. " +
            "Search terms appear only after `minSessions` different sessions searched for them.",
    )
    @GetMapping("/reports/overview")
    fun overview(
        @RequestParam(defaultValue = "30") days: Int,
        @RequestParam(defaultValue = "2") minSessions: Int,
    ): AnalyticsOverviewDto = analytics.overview(days.coerceIn(1, 365), minSessions.coerceIn(1, 100))
}
