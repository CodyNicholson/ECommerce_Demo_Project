package com.harborpine.dil.controller

import com.harborpine.dil.data.CatalogRepository
import com.harborpine.dil.data.CustomerRepository
import com.harborpine.dil.data.OrderRepository
import com.harborpine.dil.data.StoreRepository
import com.harborpine.dil.data.UserRepository
import com.harborpine.dil.error.ApiException
import com.harborpine.dil.model.BrandDto
import com.harborpine.dil.model.CategoryDto
import com.harborpine.dil.model.CreateReviewRequest
import com.harborpine.dil.model.CustomerDto
import com.harborpine.dil.model.LoginRequest
import com.harborpine.dil.model.LoyaltyDto
import com.harborpine.dil.model.OrderDetailDto
import com.harborpine.dil.model.OrderSummaryDto
import com.harborpine.dil.model.PagedResult
import com.harborpine.dil.model.ProductDetailDto
import com.harborpine.dil.model.ProductQuery
import com.harborpine.dil.model.ProductSummaryDto
import com.harborpine.dil.model.PromotionDto
import com.harborpine.dil.model.PromotionValidationResult
import com.harborpine.dil.model.ReviewDto
import com.harborpine.dil.model.SessionUserDto
import com.harborpine.dil.model.StoreDto
import com.harborpine.dil.model.ValidatePromotionRequest
import com.harborpine.dil.model.WebCheckoutRequest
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
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.net.URI

/**
 * Point of sale #1 - the e-commerce website (EcommerceWebApp, Next.js).
 * Full catalog browsing with rich product pages, customer accounts, order history and checkout.
 */
@RestController
@RequestMapping(ApiRoutes.WEB_V1, produces = [MediaType.APPLICATION_JSON_VALUE])
@Tag(name = "Web storefront")
class WebController(
    private val catalog: CatalogRepository,
    private val customers: CustomerRepository,
    private val orders: OrderRepository,
    private val stores: StoreRepository,
    private val users: UserRepository,
    private val orderService: OrderService,
) {
    // ------------------------------------------------------------ Catalog
    @Operation(summary = "Category tree with product counts (top-level categories with their subcategories)")
    @GetMapping("/categories")
    fun getCategories(): List<CategoryDto> = catalog.getCategoryTree()

    @GetMapping("/brands")
    fun getBrands(): List<BrandDto> = catalog.getBrands()

    @Operation(summary = "Search, filter, sort and paginate the catalog")
    @GetMapping("/products")
    fun getProducts(@ModelAttribute query: ProductQuery): PagedResult<ProductSummaryDto> = catalog.searchProducts(query)

    @GetMapping("/products/featured")
    fun getFeatured(@RequestParam(defaultValue = "8") limit: Int): List<ProductSummaryDto> = catalog.getFeatured(limit.coerceIn(1, 24))

    @GetMapping("/products/best-sellers")
    fun getBestSellers(@RequestParam(defaultValue = "8") limit: Int, @RequestParam(defaultValue = "90") days: Int): List<ProductSummaryDto> =
        catalog.getBestSellers(limit.coerceIn(1, 24), days.coerceIn(1, 730), "WEB")

    @GetMapping("/products/deals")
    fun getDeals(@RequestParam(defaultValue = "8") limit: Int): List<ProductSummaryDto> = catalog.getDeals(limit.coerceIn(1, 24))

    @Operation(summary = "Product detail page: description, attributes, rating breakdown, store availability and related items")
    @GetMapping("/products/{slug}")
    fun getProduct(@PathVariable slug: String): ProductDetailDto = catalog.getProduct(null, slug)

    @GetMapping("/products/{productId:\\d+}/reviews")
    fun getReviews(
        @PathVariable productId: Int,
        @RequestParam(defaultValue = "1") page: Int,
        @RequestParam(defaultValue = "10") pageSize: Int,
        @RequestParam(required = false) sort: String?,
    ): PagedResult<ReviewDto> = catalog.getReviews(productId, page, pageSize, sort)

    @PostMapping("/products/{productId:\\d+}/reviews")
    @ResponseStatus(HttpStatus.CREATED)
    fun addReview(@PathVariable productId: Int, @RequestBody request: CreateReviewRequest): ReviewDto = catalog.addReview(productId, request)

    // ------------------------------------------------------------ Stores (pickup / store locator)
    @GetMapping("/stores")
    fun getStores(): List<StoreDto> = stores.getStores()

    // ------------------------------------------------------------ Customers
    @Operation(summary = "Demo sign-in for any account (customer, employee or admin) by email, no password. Returns the role and permissions.")
    @PostMapping("/users/login")
    fun userLogin(@RequestBody request: LoginRequest): SessionUserDto = SessionUserDto.from(users.signIn(request.email))

    @Operation(summary = "The signed-in account behind a storefront session: role, permissions and linked customer profile")
    @GetMapping("/users/{userId:\\d+}")
    fun sessionUser(@PathVariable userId: Int): SessionUserDto {
        val user = users.getUser(userId)
        if (!user.isActive) throw ApiException.notFound("User $userId not found.")
        return SessionUserDto.from(user)
    }

    @Operation(summary = "Demo sign-in: looks a customer up by email (no password in this demo)")
    @PostMapping("/customers/login")
    fun login(@RequestBody request: LoginRequest): CustomerDto = customers.getCustomerByEmail(request.email)

    @GetMapping("/customers/{customerId:\\d+}")
    fun getCustomer(@PathVariable customerId: Int): CustomerDto = customers.getCustomer(customerId)

    @GetMapping("/customers/{customerId:\\d+}/loyalty")
    fun getLoyalty(@PathVariable customerId: Int): LoyaltyDto = customers.getLoyalty(customerId)

    @Operation(summary = "Order history across every channel (web, app and in-store purchases linked by loyalty number)")
    @GetMapping("/customers/{customerId:\\d+}/orders")
    fun getOrders(
        @PathVariable customerId: Int,
        @RequestParam(required = false) channel: String?,
        @RequestParam(defaultValue = "1") page: Int,
        @RequestParam(defaultValue = "10") pageSize: Int,
    ): PagedResult<OrderSummaryDto> = orders.getCustomerOrders(customerId, channel, page, pageSize)

    @GetMapping("/customers/{customerId:\\d+}/orders/{orderNumber}")
    fun getOrder(@PathVariable customerId: Int, @PathVariable orderNumber: String): OrderDetailDto =
        orders.getCustomerOrder(customerId, orderNumber)

    @GetMapping("/customers/{customerId:\\d+}/wishlist")
    fun getWishlist(@PathVariable customerId: Int): List<ProductSummaryDto> =
        catalog.getProductsByIds(customers.getWishlistProductIds(customerId))

    @PutMapping("/customers/{customerId:\\d+}/wishlist/{productId:\\d+}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun addToWishlist(@PathVariable customerId: Int, @PathVariable productId: Int) = customers.addToWishlist(customerId, productId)

    @DeleteMapping("/customers/{customerId:\\d+}/wishlist/{productId:\\d+}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun removeFromWishlist(@PathVariable customerId: Int, @PathVariable productId: Int) = customers.removeFromWishlist(customerId, productId)

    // ------------------------------------------------------------ Checkout
    @GetMapping("/promotions")
    fun getPromotions(): List<PromotionDto> = customers.getActivePromotions("WEB")

    @PostMapping("/promotions/validate")
    fun validatePromotion(@RequestBody request: ValidatePromotionRequest): PromotionValidationResult =
        customers.validatePromotion(request.code, "WEB", request.subtotal)

    @Operation(summary = "Checkout: ship-to-home or buy-online-pickup-in-store")
    @PostMapping("/orders")
    fun placeOrder(@RequestBody request: WebCheckoutRequest): ResponseEntity<OrderDetailDto> {
        val order = orderService.placeWebOrder(request)
        return ResponseEntity.created(URI.create("${ApiRoutes.WEB_V1}/customers/${request.customerId}/orders/${order.orderNumber}")).body(order)
    }
}
