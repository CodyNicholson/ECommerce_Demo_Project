package com.harborpine.dil.controller

import com.harborpine.dil.data.CatalogRepository
import com.harborpine.dil.data.CustomerRepository
import com.harborpine.dil.data.OrderRepository
import com.harborpine.dil.data.StoreRepository
import com.harborpine.dil.error.ApiException
import com.harborpine.dil.model.AppConfigDto
import com.harborpine.dil.model.CustomerDto
import com.harborpine.dil.model.LoginRequest
import com.harborpine.dil.model.LoyaltyDto
import com.harborpine.dil.model.MobileCheckoutRequest
import com.harborpine.dil.model.MobileDeviceDto
import com.harborpine.dil.model.MobileHomeDto
import com.harborpine.dil.model.MobileProductCardDto
import com.harborpine.dil.model.OrderDetailDto
import com.harborpine.dil.model.OrderSummaryDto
import com.harborpine.dil.model.PagedResult
import com.harborpine.dil.model.ProductDetailDto
import com.harborpine.dil.model.ProductQuery
import com.harborpine.dil.model.PromotionValidationResult
import com.harborpine.dil.model.RegisterDeviceRequest
import com.harborpine.dil.model.ReviewDto
import com.harborpine.dil.model.StoreAvailabilityDto
import com.harborpine.dil.model.StoreDto
import com.harborpine.dil.model.TrackingDto
import com.harborpine.dil.model.ValidatePromotionRequest
import com.harborpine.dil.service.OrderService
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.ModelAttribute
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.net.URI
import java.time.ZoneOffset
import java.time.ZonedDateTime
import java.util.UUID

/**
 * Point of sale #2 - the iOS / Android shopping app.
 * Versioned, compact payloads (product cards instead of full products), device registration
 * for push notifications, a single "home" call, barcode scanning, store locator and order tracking.
 */
@RestController
@RequestMapping(ApiRoutes.MOBILE_V1, produces = [MediaType.APPLICATION_JSON_VALUE])
@Tag(name = "Mobile app")
class MobileController(
    private val catalog: CatalogRepository,
    private val customers: CustomerRepository,
    private val orders: OrderRepository,
    private val stores: StoreRepository,
    private val orderService: OrderService,
) {
    companion object {
        private val MINIMUM_VERSION = listOf(4, 0, 0)

        /** Parses "4.1" / "4.1.2" / "4.1.2.7"; null when it isn't a version number. */
        private fun parseVersion(value: String?): List<Int>? {
            val parts = value?.trim()?.split('.') ?: return null
            if (parts.size !in 2..4) return null
            return parts.map { it.toIntOrNull()?.takeIf { n -> n >= 0 } ?: return null }
        }

        private fun isOlder(version: List<Int>, than: List<Int>): Boolean {
            for (i in 0 until maxOf(version.size, than.size)) {
                val a = version.getOrElse(i) { 0 }
                val b = than.getOrElse(i) { 0 }
                if (a != b) return a < b
            }
            return false
        }
    }

    @Operation(summary = "Remote config the app reads on launch (forced upgrade, feature flags, shipping rules)")
    @GetMapping("/config")
    fun getConfig(@RequestHeader("X-App-Version", required = false) appVersion: String?): AppConfigDto {
        val version = parseVersion(appVersion)
        return AppConfigDto(
            forceUpgrade = version != null && isOlder(version, MINIMUM_VERSION),
            freeShippingThreshold = OrderService.FREE_SHIPPING_THRESHOLD,
            standardShippingRate = OrderService.STANDARD_SHIPPING,
        )
    }

    @Operation(summary = "Register (or refresh) a device and its push token. Call on every app launch.")
    @PostMapping("/devices")
    fun registerDevice(@RequestBody request: RegisterDeviceRequest): MobileDeviceDto = customers.registerDevice(request)

    @GetMapping("/devices/{deviceUuid}")
    fun getDevice(@PathVariable deviceUuid: UUID): MobileDeviceDto =
        customers.getDevice(deviceUuid) ?: throw ApiException.notFound("Device not registered.")

    @Operation(summary = "Everything the home screen needs in one round trip")
    @GetMapping("/home")
    fun getHome(@RequestParam(required = false) customerId: Int?): MobileHomeDto {
        val customer = customerId?.let { customers.getCustomer(it) }
        val hour = ZonedDateTime.now(ZoneOffset.ofHours(-6)).hour
        val greeting = when {
            hour < 12 -> "Good morning"
            hour < 18 -> "Good afternoon"
            else -> "Good evening"
        } + (customer?.let { ", ${it.firstName}!" } ?: "!")

        return MobileHomeDto(
            greeting = greeting,
            loyalty = customer?.let { customers.getLoyalty(it.customerId) },
            promotions = customers.getActivePromotions("MOBILE"),
            categories = catalog.getCategoryTree(),
            featured = catalog.getFeatured(10).map(MobileProductCardDto::from),
            bestSellers = catalog.getBestSellers(10, 60, "MOBILE").map(MobileProductCardDto::from),
            deals = catalog.getDeals(10).map(MobileProductCardDto::from),
            latestOrder = customer?.let { orders.getLatestOrder(it.customerId) },
        )
    }

    @GetMapping("/products")
    fun getProducts(@ModelAttribute query: ProductQuery): PagedResult<MobileProductCardDto> {
        query.pageSize = query.pageSize.coerceIn(1, 40)
        return catalog.searchProducts(query).map(MobileProductCardDto::from)
    }

    @GetMapping("/products/{productId:\\d+}")
    fun getProduct(@PathVariable productId: Int): ProductDetailDto = catalog.getProduct(productId, null)

    @Operation(summary = "In-app barcode scanner: look a product up by UPC (or SKU) while browsing a store")
    @GetMapping("/products/scan/{code}")
    fun scan(@PathVariable code: String): ProductDetailDto = catalog.getProductByCode(code)

    @GetMapping("/products/{productId:\\d+}/reviews")
    fun getReviews(@PathVariable productId: Int, @RequestParam(defaultValue = "1") page: Int): PagedResult<ReviewDto> =
        catalog.getReviews(productId, page, 5, "helpful")

    // ------------------------------------------------------------ Stores
    @Operation(summary = "Store locator using the phone's GPS position")
    @GetMapping("/stores/nearby")
    fun getNearbyStores(
        @RequestParam lat: Double,
        @RequestParam lng: Double,
        @RequestParam(defaultValue = "5000") radiusKm: Double,
    ): List<StoreDto> = stores.getNearbyStores(lat, lng, radiusKm)

    @GetMapping("/stores/{storeId:\\d+}/availability/{productId:\\d+}")
    fun getAvailability(@PathVariable storeId: Int, @PathVariable productId: Int): StoreAvailabilityDto =
        stores.getAvailability(storeId, productId)

    // ------------------------------------------------------------ Account
    @PostMapping("/auth/login")
    fun login(@RequestBody request: LoginRequest): CustomerDto = customers.getCustomerByEmail(request.email)

    @GetMapping("/customers/{customerId:\\d+}/loyalty")
    fun getLoyalty(@PathVariable customerId: Int): LoyaltyDto = customers.getLoyalty(customerId)

    @GetMapping("/customers/{customerId:\\d+}/orders")
    fun getOrders(
        @PathVariable customerId: Int,
        @RequestParam(defaultValue = "1") page: Int,
        @RequestParam(defaultValue = "20") pageSize: Int,
    ): PagedResult<OrderSummaryDto> = orders.getCustomerOrders(customerId, null, page, pageSize)

    @GetMapping("/customers/{customerId:\\d+}/orders/{orderNumber}")
    fun getOrder(@PathVariable customerId: Int, @PathVariable orderNumber: String): OrderDetailDto =
        orders.getCustomerOrder(customerId, orderNumber)

    @Operation(summary = "Order tracking screen: carrier shipments plus the status timeline")
    @GetMapping("/customers/{customerId:\\d+}/orders/{orderNumber}/tracking")
    fun track(@PathVariable customerId: Int, @PathVariable orderNumber: String): TrackingDto {
        val order = orders.getCustomerOrder(customerId, orderNumber)
        return TrackingDto(order.orderNumber, order.status, order.fulfillmentType, order.shipments, order.statusHistory)
    }

    @GetMapping("/customers/{customerId:\\d+}/wishlist")
    fun getWishlist(@PathVariable customerId: Int): List<MobileProductCardDto> =
        catalog.getProductsByIds(customers.getWishlistProductIds(customerId)).map(MobileProductCardDto::from)

    @PutMapping("/customers/{customerId:\\d+}/wishlist/{productId:\\d+}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun addToWishlist(@PathVariable customerId: Int, @PathVariable productId: Int) = customers.addToWishlist(customerId, productId)

    @DeleteMapping("/customers/{customerId:\\d+}/wishlist/{productId:\\d+}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun removeFromWishlist(@PathVariable customerId: Int, @PathVariable productId: Int) = customers.removeFromWishlist(customerId, productId)

    // ------------------------------------------------------------ Checkout
    @PostMapping("/promotions/validate")
    fun validatePromotion(@RequestBody request: ValidatePromotionRequest): PromotionValidationResult =
        customers.validatePromotion(request.code, "MOBILE", request.subtotal)

    @Operation(summary = "In-app checkout (Apple Pay / Google Pay / card / PayPal). The device must be registered first.")
    @PostMapping("/orders")
    fun placeOrder(@RequestBody request: MobileCheckoutRequest): ResponseEntity<OrderDetailDto> {
        val order = orderService.placeMobileOrder(request)
        return ResponseEntity.created(URI.create("${ApiRoutes.MOBILE_V1}/customers/${request.customerId}/orders/${order.orderNumber}")).body(order)
    }
}
