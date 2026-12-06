package com.harborpine.dil.data

import com.harborpine.dil.error.ApiException
import com.harborpine.dil.model.AddressDto
import com.harborpine.dil.model.CustomerDto
import com.harborpine.dil.model.LoyaltyDto
import com.harborpine.dil.model.MobileDeviceDto
import com.harborpine.dil.model.PromotionDto
import com.harborpine.dil.model.PromotionValidationResult
import com.harborpine.dil.model.RegisterDeviceRequest
import com.harborpine.dil.model.cents
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.OffsetDateTime
import java.util.UUID

/** Customers, addresses, loyalty, wishlists, promotions and mobile devices. */
@Repository
class CustomerRepository(private val db: JdbcClient) {

    companion object {
        private const val CUSTOMER_SELECT = """
            SELECT c.customer_id, c.first_name, c.last_name, c.email, c.phone, c.loyalty_number,
                   c.loyalty_tier::text AS loyalty_tier, c.loyalty_points, c.marketing_opt_in, c.home_store_id,
                   l.name AS home_store_name, c.created_at
            FROM customers c LEFT JOIN locations l ON l.location_id = c.home_store_id
        """

        private const val PROMOTION_SELECT = """
            SELECT promotion_id, code, description, discount_type::text AS discount_type, discount_value, min_subtotal,
                   channel::text AS channel, starts_at, ends_at
            FROM promotions
        """

        private const val DEVICE_COLUMNS =
            "device_id, device_uuid, customer_id, platform::text AS platform, os_version, app_version, push_enabled, registered_at, last_seen_at"

        /** Lifetime-spend thresholds used to assign loyalty tiers. */
        val TIERS: List<Pair<String, BigDecimal>> = listOf(
            "BRONZE" to BigDecimal.ZERO,
            "SILVER" to BigDecimal(1500),
            "GOLD" to BigDecimal(3500),
            "PLATINUM" to BigDecimal(6000),
        )
    }

    private data class LoyaltyRow(val loyaltyNumber: String, val tier: String, val points: Int, val lifetimeSpend: BigDecimal)

    fun getCustomer(customerId: Int): CustomerDto {
        val customer = db.one<CustomerDto>("$CUSTOMER_SELECT WHERE c.customer_id = :customerId", mapOf("customerId" to customerId))
            ?: throw ApiException.notFound("Customer $customerId was not found.")
        return customer.apply { addresses = getAddresses(customerId) }
    }

    fun getCustomerByEmail(email: String): CustomerDto {
        val customer = db.one<CustomerDto>("$CUSTOMER_SELECT WHERE lower(c.email) = lower(:email)", mapOf("email" to email.trim()))
            ?: throw ApiException.notFound("No account exists for that email address.")
        return customer.apply { addresses = getAddresses(customerId) }
    }

    /** Register lookup: loyalty number, phone or email. */
    fun lookupCustomer(loyaltyNumber: String?, phone: String?, email: String?): CustomerDto {
        if (loyaltyNumber.isNullOrBlank() && phone.isNullOrBlank() && email.isNullOrBlank()) {
            throw ApiException.badRequest("Provide a loyaltyNumber, phone or email.")
        }
        val customer = db.one<CustomerDto>(
            """
            $CUSTOMER_SELECT
            WHERE (:loyaltyNumber::text IS NOT NULL AND c.loyalty_number = :loyaltyNumber::text)
               OR (:phone::text IS NOT NULL AND regexp_replace(c.phone, '\D', '', 'g') = regexp_replace(:phone::text, '\D', '', 'g'))
               OR (:email::text IS NOT NULL AND lower(c.email) = lower(:email::text))
            LIMIT 1
            """,
            mapOf("loyaltyNumber" to loyaltyNumber?.ifBlank { null }, "phone" to phone?.ifBlank { null }, "email" to email?.ifBlank { null }),
        ) ?: throw ApiException.notFound("No matching loyalty member was found.")
        return customer.apply { addresses = getAddresses(customerId) }
    }

    private fun getAddresses(customerId: Int): List<AddressDto> = db.list(
        """
        SELECT address_id, label, recipient, line1, line2, city, state, postal_code, country, is_default
        FROM addresses WHERE customer_id = :customerId ORDER BY is_default DESC, address_id
        """,
        mapOf("customerId" to customerId),
    )

    fun getLoyalty(customerId: Int): LoyaltyDto {
        val row = db.one<LoyaltyRow>(
            """
            SELECT c.loyalty_number, c.loyalty_tier::text AS tier, c.loyalty_points AS points,
                   COALESCE((SELECT SUM(o.grand_total) FROM orders o WHERE o.customer_id = c.customer_id AND o.status <> 'CANCELLED'), 0)
                 - COALESCE((SELECT SUM(r.refund_amount) FROM returns r JOIN orders o ON o.order_id = r.order_id WHERE o.customer_id = c.customer_id), 0)
                   AS lifetime_spend
            FROM customers c WHERE c.customer_id = :customerId
            """,
            mapOf("customerId" to customerId),
        ) ?: throw ApiException.notFound("Customer $customerId was not found.")

        val next = TIERS.firstOrNull { it.second > row.lifetimeSpend }
        return LoyaltyDto(
            customerId = customerId,
            loyaltyNumber = row.loyaltyNumber,
            tier = row.tier,
            points = row.points,
            lifetimeSpend = row.lifetimeSpend,
            nextTier = next?.first,
            spendToNextTier = next?.let { it.second - row.lifetimeSpend },
        )
    }

    // ------------------------------------------------------------ Wishlist
    fun getWishlistProductIds(customerId: Int): List<Int> = db.list(
        "SELECT product_id FROM wishlist_items WHERE customer_id = :customerId ORDER BY added_at DESC",
        mapOf("customerId" to customerId),
    )

    fun addToWishlist(customerId: Int, productId: Int) {
        try {
            db.exec(
                "INSERT INTO wishlist_items (customer_id, product_id) VALUES (:customerId, :productId) ON CONFLICT DO NOTHING",
                mapOf("customerId" to customerId, "productId" to productId),
            )
        } catch (_: DataIntegrityViolationException) {
            throw ApiException.notFound("Customer or product not found.")
        }
    }

    fun removeFromWishlist(customerId: Int, productId: Int) {
        db.exec(
            "DELETE FROM wishlist_items WHERE customer_id = :customerId AND product_id = :productId",
            mapOf("customerId" to customerId, "productId" to productId),
        )
    }

    // ------------------------------------------------------------ Promotions
    fun getActivePromotions(channel: String): List<PromotionDto> = db.list(
        """
        $PROMOTION_SELECT
        WHERE is_active AND starts_at <= now() AND (ends_at IS NULL OR ends_at >= now())
          AND (channel IS NULL OR channel::text = :channel)
        ORDER BY ends_at NULLS LAST, promotion_id
        """,
        mapOf("channel" to channel),
    )

    /** Validates a promo code for a channel and subtotal. Safe to call inside an order transaction. */
    fun validatePromotion(code: String?, channel: String, subtotal: BigDecimal): PromotionValidationResult {
        fun invalid(message: String) = PromotionValidationResult(isValid = false, message = message)
        if (code.isNullOrBlank()) return invalid("No promo code supplied.")

        val promo = db.one<PromotionDto>("$PROMOTION_SELECT WHERE upper(code) = upper(:code) AND is_active", mapOf("code" to code.trim()))
            ?: return invalid("That promo code is not valid.")
        val now = OffsetDateTime.now()
        if (promo.startsAt > now || (promo.endsAt != null && promo.endsAt < now)) return invalid("That promo code has expired.")
        if (promo.channel != null && promo.channel != channel) {
            return invalid("${promo.code} can only be used for ${promo.channel.replace('_', '-').lowercase()} orders.")
        }
        if (subtotal < promo.minSubtotal) {
            return invalid("${promo.code} requires a subtotal of at least ${"$%,.2f".format(promo.minSubtotal)}.")
        }

        val discount = when (promo.discountType) {
            "PERCENT" -> (subtotal * promo.discountValue).divide(BigDecimal(100), 2, RoundingMode.HALF_UP)
            "FIXED_AMOUNT" -> promo.discountValue.min(subtotal)
            else -> BigDecimal.ZERO
        }
        return PromotionValidationResult(
            isValid = true,
            message = "Promo code applied.",
            code = promo.code,
            description = promo.description,
            discountAmount = discount.cents(),
            freeShipping = promo.discountType == "FREE_SHIPPING",
            promotionId = promo.promotionId,
        )
    }

    // ------------------------------------------------------------ Mobile devices
    fun registerDevice(req: RegisterDeviceRequest): MobileDeviceDto {
        val platform = req.platform.uppercase()
        if (platform != "IOS" && platform != "ANDROID") throw ApiException.badRequest("platform must be IOS or ANDROID.")
        if (req.appVersion.isBlank()) throw ApiException.badRequest("appVersion is required.")
        try {
            return db.one<MobileDeviceDto>(
                """
                INSERT INTO mobile_devices (customer_id, device_uuid, platform, os_version, app_version, push_token, push_enabled)
                VALUES (:customerId, :deviceUuid, :platform::device_platform, :osVersion, :appVersion, :pushToken, :pushEnabled)
                ON CONFLICT (device_uuid) DO UPDATE SET
                    customer_id  = COALESCE(EXCLUDED.customer_id, mobile_devices.customer_id),
                    platform     = EXCLUDED.platform,
                    os_version   = EXCLUDED.os_version,
                    app_version  = EXCLUDED.app_version,
                    push_token   = COALESCE(EXCLUDED.push_token, mobile_devices.push_token),
                    push_enabled = EXCLUDED.push_enabled,
                    last_seen_at = now()
                RETURNING $DEVICE_COLUMNS
                """,
                mapOf(
                    "customerId" to req.customerId,
                    "deviceUuid" to req.deviceUuid,
                    "platform" to platform,
                    "osVersion" to req.osVersion,
                    "appVersion" to req.appVersion,
                    "pushToken" to req.pushToken,
                    "pushEnabled" to req.pushEnabled,
                ),
            )!!
        } catch (_: DataIntegrityViolationException) {
            throw ApiException.notFound("Customer ${req.customerId} was not found.")
        }
    }

    fun getDevice(deviceUuid: UUID): MobileDeviceDto? = db.one(
        "UPDATE mobile_devices SET last_seen_at = now() WHERE device_uuid = :deviceUuid RETURNING $DEVICE_COLUMNS",
        mapOf("deviceUuid" to deviceUuid),
    )
}
