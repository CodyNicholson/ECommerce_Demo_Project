package com.harborpine.dil.model

import com.fasterxml.jackson.annotation.JsonIgnore
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.LocalDate
import java.time.OffsetDateTime
import java.util.UUID
import kotlin.math.ceil

// Request / response contracts for all three controllers. Field names are serialized as-is (camelCase).

private val json: JsonMapper = JsonMapper.builder().build()

// ---------------------------------------------------------------- Shared
data class PagedResult<T>(
    val items: List<T>,
    val page: Int,
    val pageSize: Int,
    val totalCount: Long,
) {
    val totalPages: Int get() = if (pageSize == 0) 0 else ceil(totalCount / pageSize.toDouble()).toInt()

    fun <R> map(transform: (T) -> R) = PagedResult(items.map(transform), page, pageSize, totalCount)
}

// ---------------------------------------------------------------- Catalog
data class CategoryDto(
    val categoryId: Int,
    val parentId: Int?,
    val name: String,
    val slug: String,
    val description: String?,
    val displayOrder: Int,
    var productCount: Long,
) {
    val children: MutableList<CategoryDto> = mutableListOf()
}

data class BrandDto(val brandId: Int, val name: String, val country: String?, val productCount: Long)

/** Query-string filters for catalog search (bound from ?search=&category=&...). */
class ProductQuery(
    var search: String? = null,
    /** Category or parent-category slug. */
    var category: String? = null,
    var brand: String? = null,
    var minPrice: BigDecimal? = null,
    var maxPrice: BigDecimal? = null,
    var onSale: Boolean? = null,
    /** featured | price_asc | price_desc | rating | newest | best_selling | name */
    var sort: String? = null,
    var page: Int = 1,
    var pageSize: Int = 24,
)

/** Fields shared by product cards and product detail pages. */
interface ProductFields {
    val productId: Int
    val name: String
    val categorySlug: String
    val brandName: String
    val listPrice: BigDecimal
    val salePrice: BigDecimal?
    val price: BigDecimal
    val imageUrl: String?
    val averageRating: BigDecimal
    val reviewCount: Long
    val onlineQuantity: Long
    val inStockOnline: Boolean get() = onlineQuantity > 0
}

data class ProductSummaryDto(
    override val productId: Int,
    val sku: String,
    override val name: String,
    val slug: String,
    val shortDescription: String?,
    val categoryName: String,
    override val categorySlug: String,
    override val brandName: String,
    override val listPrice: BigDecimal,
    override val salePrice: BigDecimal?,
    override val price: BigDecimal,
    val color: String?,
    override val imageUrl: String?,
    override val averageRating: BigDecimal,
    override val reviewCount: Long,
    val isFeatured: Boolean,
    override val onlineQuantity: Long,
) : ProductFields

data class ProductDetailDto(
    override val productId: Int,
    val sku: String,
    override val name: String,
    val slug: String,
    val shortDescription: String?,
    val categoryName: String,
    override val categorySlug: String,
    override val brandName: String,
    override val listPrice: BigDecimal,
    override val salePrice: BigDecimal?,
    override val price: BigDecimal,
    val color: String?,
    override val imageUrl: String?,
    override val averageRating: BigDecimal,
    override val reviewCount: Long,
    val isFeatured: Boolean,
    override val onlineQuantity: Long,
    val upc: String,
    val description: String?,
    val weightKg: BigDecimal?,
    val parentCategoryName: String?,
    val parentCategorySlug: String?,
    val categoryId: Int,
    val brandId: Int,
    @get:JsonIgnore val attributesJson: String,
) : ProductFields {
    val attributes: JsonNode get() = json.readTree(attributesJson)
    var storeAvailability: List<StoreAvailabilityDto> = emptyList()
    var relatedProducts: List<ProductSummaryDto> = emptyList()
    var ratingBreakdown: List<RatingBucketDto> = emptyList()
}

data class RatingBucketDto(val rating: Int, val count: Long)

data class StoreAvailabilityDto(
    val locationId: Int,
    val code: String,
    val name: String,
    val city: String,
    val state: String,
    val quantityAvailable: Int,
)

data class ReviewDto(
    val reviewId: Int,
    val productId: Int,
    val rating: Int,
    val title: String?,
    val body: String?,
    val reviewerName: String,
    val isVerifiedPurchase: Boolean,
    val helpfulVotes: Int,
    val createdAt: OffsetDateTime,
)

data class CreateReviewRequest(val customerId: Int, val rating: Int, val title: String? = null, val body: String? = null)

/** Lightweight product card used by the mobile app to keep payloads small. */
data class MobileProductCardDto(
    val productId: Int,
    val name: String,
    val brandName: String,
    val price: BigDecimal,
    val wasPrice: BigDecimal?,
    val averageRating: BigDecimal,
    val reviewCount: Long,
    val imageUrl: String?,
    val categorySlug: String,
    val inStockOnline: Boolean,
) {
    companion object {
        fun from(p: ProductFields) = MobileProductCardDto(
            productId = p.productId,
            name = p.name,
            brandName = p.brandName,
            price = p.price,
            wasPrice = if (p.salePrice != null) p.listPrice else null,
            averageRating = p.averageRating,
            reviewCount = p.reviewCount,
            imageUrl = p.imageUrl,
            categorySlug = p.categorySlug,
            inStockOnline = p.inStockOnline,
        )
    }
}

// ---------------------------------------------------------------- Customers
data class CustomerDto(
    val customerId: Int,
    val firstName: String,
    val lastName: String,
    val email: String,
    val phone: String?,
    val loyaltyNumber: String?,
    val loyaltyTier: String,
    val loyaltyPoints: Int,
    val marketingOptIn: Boolean,
    val homeStoreId: Int?,
    val homeStoreName: String?,
    val createdAt: OffsetDateTime,
) {
    var addresses: List<AddressDto> = emptyList()
}

data class AddressDto(
    val addressId: Int,
    val label: String,
    val recipient: String,
    val line1: String,
    val line2: String?,
    val city: String,
    val state: String,
    val postalCode: String,
    val country: String,
    val isDefault: Boolean,
)

data class LoyaltyDto(
    val customerId: Int,
    val loyaltyNumber: String,
    val tier: String,
    val points: Int,
    val lifetimeSpend: BigDecimal,
    val nextTier: String?,
    val spendToNextTier: BigDecimal?,
) {
    /** Every 100 points is worth $5 in rewards. */
    val rewardsValue: BigDecimal get() = BigDecimal(points / 100 * 5)
}

data class LoginRequest(val email: String = "")

// ---------------------------------------------------------------- Promotions
data class PromotionDto(
    val promotionId: Int,
    val code: String,
    val description: String,
    val discountType: String,
    val discountValue: BigDecimal,
    val minSubtotal: BigDecimal,
    val channel: String?,
    val startsAt: OffsetDateTime,
    val endsAt: OffsetDateTime?,
)

data class ValidatePromotionRequest(val code: String = "", val subtotal: BigDecimal = BigDecimal.ZERO)

data class PromotionValidationResult(
    val isValid: Boolean,
    val message: String,
    val code: String? = null,
    val description: String? = null,
    val discountAmount: BigDecimal = BigDecimal.ZERO,
    val freeShipping: Boolean = false,
    @get:JsonIgnore val promotionId: Int? = null,
)

// ---------------------------------------------------------------- Orders
data class OrderSummaryDto(
    val orderId: Int,
    val orderNumber: String,
    val channel: String,
    val status: String,
    val fulfillmentType: String,
    val customerId: Int?,
    val customerName: String?,
    val locationId: Int,
    val locationName: String,
    val subtotal: BigDecimal,
    val discountTotal: BigDecimal,
    val shippingTotal: BigDecimal,
    val taxTotal: BigDecimal,
    val grandTotal: BigDecimal,
    val currency: String,
    val itemCount: Int,
    val loyaltyPointsEarned: Int,
    val placedAt: OffsetDateTime,
    val updatedAt: OffsetDateTime,
)

data class OrderDetailDto(
    val orderId: Int,
    val orderNumber: String,
    val channel: String,
    val status: String,
    val fulfillmentType: String,
    val customerId: Int?,
    val customerName: String?,
    val locationId: Int,
    val locationName: String,
    val subtotal: BigDecimal,
    val discountTotal: BigDecimal,
    val shippingTotal: BigDecimal,
    val taxTotal: BigDecimal,
    val grandTotal: BigDecimal,
    val currency: String,
    val itemCount: Int,
    val loyaltyPointsEarned: Int,
    val placedAt: OffsetDateTime,
    val updatedAt: OffsetDateTime,
    val promotionCode: String?,
    val shipRecipient: String?,
    val shipLine1: String?,
    val shipLine2: String?,
    val shipCity: String?,
    val shipState: String?,
    val shipPostalCode: String?,
    val notes: String?,
    val registerNumber: Int?,
    val employeeName: String?,
    val devicePlatform: String?,
) {
    var items: List<OrderItemDto> = emptyList()
    var payments: List<PaymentDto> = emptyList()
    var shipments: List<ShipmentDto> = emptyList()
    var statusHistory: List<StatusHistoryDto> = emptyList()
    var returns: List<ReturnDto> = emptyList()
}

data class OrderItemDto(
    val orderItemId: Int,
    val productId: Int,
    val sku: String,
    val productName: String,
    val productSlug: String?,
    val categorySlug: String?,
    val quantity: Int,
    val unitPrice: BigDecimal,
    val discountAmount: BigDecimal,
    val lineTotal: BigDecimal,
    val quantityReturned: Int,
)

data class PaymentDto(
    val paymentId: Int,
    val method: String,
    val status: String,
    val amount: BigDecimal,
    val cardBrand: String?,
    val cardLast4: String?,
    val transactionRef: String,
    val processedAt: OffsetDateTime,
)

data class ShipmentDto(
    val shipmentId: Int,
    val carrier: String,
    val serviceLevel: String,
    val trackingNumber: String,
    val status: String,
    val shippedAt: OffsetDateTime?,
    val estimatedDelivery: LocalDate?,
    val deliveredAt: OffsetDateTime?,
)

data class StatusHistoryDto(val status: String, val changedAt: OffsetDateTime, val note: String?)

data class ReturnDto(
    val returnId: Int,
    val rmaNumber: String,
    val orderNumber: String,
    val orderItemId: Int,
    val productName: String,
    val quantity: Int,
    val reason: String,
    val refundAmount: BigDecimal,
    val restocked: Boolean,
    val locationName: String?,
    val createdAt: OffsetDateTime,
)

data class OrderLineRequest(
    val productId: Int? = null,
    /** In-store only: a SKU or UPC scanned at the register. */
    val code: String? = null,
    val quantity: Int = 1,
)

data class PaymentRequest(
    /** CREDIT_CARD | DEBIT_CARD | CASH | PAYPAL | APPLE_PAY | GOOGLE_PAY | GIFT_CARD */
    val method: String = "CREDIT_CARD",
    val cardBrand: String? = null,
    val cardLast4: String? = null,
    /** Cash tendered at the register (in-store CASH only). */
    val amountTendered: BigDecimal? = null,
)

data class ShippingAddressRequest(
    val recipient: String = "",
    val line1: String = "",
    val line2: String? = null,
    val city: String = "",
    val state: String = "",
    val postalCode: String = "",
)

data class WebCheckoutRequest(
    val customerId: Int,
    val items: List<OrderLineRequest> = emptyList(),
    /** SHIP_TO_HOME | BUY_ONLINE_PICKUP_IN_STORE */
    val fulfillmentType: String = "SHIP_TO_HOME",
    val pickupStoreId: Int? = null,
    val shippingAddressId: Int? = null,
    val shippingAddress: ShippingAddressRequest? = null,
    val promoCode: String? = null,
    val payment: PaymentRequest = PaymentRequest(),
    val notes: String? = null,
)

data class MobileCheckoutRequest(
    val deviceUuid: UUID,
    val customerId: Int,
    val items: List<OrderLineRequest> = emptyList(),
    val fulfillmentType: String = "SHIP_TO_HOME",
    val pickupStoreId: Int? = null,
    val shippingAddressId: Int? = null,
    val promoCode: String? = null,
    val payment: PaymentRequest = PaymentRequest(method = "APPLE_PAY"),
)

data class InStoreSaleRequest(
    val registerId: Int,
    val employeeId: Int,
    /** Optional loyalty number scanned at the register. */
    val loyaltyNumber: String? = null,
    val items: List<OrderLineRequest> = emptyList(),
    val promoCode: String? = null,
    val payment: PaymentRequest = PaymentRequest(),
)

data class ReceiptDto(
    val order: OrderDetailDto,
    val amountTendered: BigDecimal,
    val changeDue: BigDecimal,
    val storeName: String,
    val message: String = "Thank you for shopping at Harbor & Pine Co.!",
)

data class InStoreReturnRequest(
    val orderNumber: String = "",
    val orderItemId: Int,
    val quantity: Int = 1,
    /** DAMAGED | WRONG_ITEM | NOT_AS_DESCRIBED | NO_LONGER_NEEDED | SIZE_OR_FIT | FOUND_BETTER_PRICE */
    val reason: String = "NO_LONGER_NEEDED",
    val employeeId: Int,
    val restock: Boolean = true,
)

data class TrackingDto(
    val orderNumber: String,
    val status: String,
    val fulfillmentType: String,
    val shipments: List<ShipmentDto>,
    val timeline: List<StatusHistoryDto>,
)

// ---------------------------------------------------------------- Stores / POS
data class StoreDto(
    val locationId: Int,
    val code: String,
    val name: String,
    val type: String,
    val addressLine1: String,
    val city: String,
    val state: String,
    val postalCode: String,
    val latitude: BigDecimal?,
    val longitude: BigDecimal?,
    val phone: String?,
    val openingHours: String?,
    val timeZone: String,
    val openedOn: LocalDate?,
    val distanceKm: Double? = null,
)

data class StoreDetailDto(val store: StoreDto, val registers: List<RegisterDto>, val employees: List<EmployeeDto>)

data class RegisterDto(val registerId: Int, val registerNumber: Int, val deviceSerial: String)

data class EmployeeDto(
    val employeeId: Int,
    val employeeNumber: String,
    val firstName: String,
    val lastName: String,
    val role: String,
    val hiredOn: LocalDate,
    val isActive: Boolean,
)

data class StoreProductLookupDto(
    val productId: Int,
    val sku: String,
    val upc: String,
    val name: String,
    val brandName: String,
    val categoryName: String,
    val listPrice: BigDecimal,
    val salePrice: BigDecimal?,
    val price: BigDecimal,
    val quantityOnHand: Int,
    val reorderPoint: Int,
    val isActive: Boolean,
)

data class InventoryItemDto(
    val productId: Int,
    val sku: String,
    val name: String,
    val categoryName: String,
    val quantityOnHand: Int,
    val quantityReserved: Int,
    val reorderPoint: Int,
    val updatedAt: OffsetDateTime,
) {
    val needsReorder: Boolean get() = quantityOnHand <= reorderPoint
}

data class DailySalesSummaryDto(
    val locationId: Int,
    val storeName: String,
    val date: LocalDate,
    val transactionCount: Int,
    val grossSales: BigDecimal,
    val discounts: BigDecimal,
    val tax: BigDecimal,
    val refunds: BigDecimal,
    val netSales: BigDecimal,
    val averageTicket: BigDecimal,
    val unitsSold: Int,
    val byPaymentMethod: List<NamedAmountDto>,
    val byEmployee: List<NamedAmountDto>,
    val topProducts: List<NamedAmountDto>,
)

data class NamedAmountDto(val name: String, val count: Long, val amount: BigDecimal)

// ---------------------------------------------------------------- Mobile
data class RegisterDeviceRequest(
    val deviceUuid: UUID,
    /** IOS | ANDROID */
    val platform: String = "IOS",
    val osVersion: String? = null,
    val appVersion: String = "",
    val pushToken: String? = null,
    val pushEnabled: Boolean = true,
    val customerId: Int? = null,
)

data class MobileDeviceDto(
    val deviceId: Int,
    val deviceUuid: UUID,
    val customerId: Int?,
    val platform: String,
    val osVersion: String?,
    val appVersion: String,
    val pushEnabled: Boolean,
    val registeredAt: OffsetDateTime,
    val lastSeenAt: OffsetDateTime,
)

data class MobileHomeDto(
    val greeting: String,
    val loyalty: LoyaltyDto?,
    val promotions: List<PromotionDto>,
    val categories: List<CategoryDto>,
    val featured: List<MobileProductCardDto>,
    val bestSellers: List<MobileProductCardDto>,
    val deals: List<MobileProductCardDto>,
    val latestOrder: OrderSummaryDto?,
)

data class AppConfigDto(
    val minimumSupportedVersion: String = "4.0.0",
    val latestVersion: String = "4.2.3",
    val forceUpgrade: Boolean = false,
    val freeShippingThreshold: BigDecimal,
    val standardShippingRate: BigDecimal,
    val supportPhone: String = "(555) 010-2000",
    val features: Map<String, Boolean> = mapOf(
        "barcodeScanner" to true,
        "storePickup" to true,
        "applePay" to true,
        "googlePay" to true,
        "wishlist" to true,
    ),
)

/** Money helper: round half away from zero to cents. */
fun BigDecimal.cents(): BigDecimal = setScale(2, RoundingMode.HALF_UP)
