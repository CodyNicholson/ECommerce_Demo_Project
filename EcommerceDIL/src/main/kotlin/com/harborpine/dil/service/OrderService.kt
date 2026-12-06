package com.harborpine.dil.service

import com.harborpine.dil.data.CustomerRepository
import com.harborpine.dil.data.OrderRepository
import com.harborpine.dil.data.exec
import com.harborpine.dil.data.list
import com.harborpine.dil.data.one
import com.harborpine.dil.data.orNoMatch
import com.harborpine.dil.error.ApiException
import com.harborpine.dil.model.InStoreReturnRequest
import com.harborpine.dil.model.InStoreSaleRequest
import com.harborpine.dil.model.MobileCheckoutRequest
import com.harborpine.dil.model.OrderDetailDto
import com.harborpine.dil.model.OrderLineRequest
import com.harborpine.dil.model.PaymentRequest
import com.harborpine.dil.model.PromotionValidationResult
import com.harborpine.dil.model.ReceiptDto
import com.harborpine.dil.model.ReturnDto
import com.harborpine.dil.model.ShippingAddressRequest
import com.harborpine.dil.model.WebCheckoutRequest
import com.harborpine.dil.model.cents
import org.slf4j.LoggerFactory
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.math.BigDecimal
import java.math.RoundingMode
import java.util.UUID

/**
 * Write side of orders. One pricing / inventory / payment pipeline shared by all three
 * points of sale (web, mobile app and in-store POS), so totals are always computed the same way.
 * Every public method runs in one database transaction; any [ApiException] rolls it back.
 */
@Service
class OrderService(
    private val db: JdbcClient,
    private val customers: CustomerRepository,
    private val orders: OrderRepository,
) {
    companion object {
        val FREE_SHIPPING_THRESHOLD = BigDecimal(75)
        val STANDARD_SHIPPING = BigDecimal("7.99")
        private val DEFAULT_TAX_RATE = BigDecimal("0.07")
        private val WEST_STATES = setOf("WA", "OR", "CA", "NV", "AZ", "UT", "CO", "ID", "MT", "WY", "NM", "TX", "AK", "HI")
        private val PAYMENT_METHODS = setOf("CREDIT_CARD", "DEBIT_CARD", "CASH", "PAYPAL", "APPLE_PAY", "GOOGLE_PAY", "GIFT_CARD")
        private val CARD_METHODS = setOf("CREDIT_CARD", "DEBIT_CARD", "APPLE_PAY", "GOOGLE_PAY")
        private val RETURN_REASONS = setOf("DAMAGED", "WRONG_ITEM", "NOT_AS_DESCRIBED", "NO_LONGER_NEEDED", "SIZE_OR_FIT", "FOUND_BETTER_PRICE")

        private fun money(amount: BigDecimal) = "$%,.2f".format(amount)
        private fun txRef(prefix: String) = (prefix + UUID.randomUUID().toString().replace("-", "")).take(24)
    }

    private val log = LoggerFactory.getLogger(OrderService::class.java)

    private data class PlaceOrderCommand(
        val channel: String,
        val customerId: Int?,
        val lines: List<OrderLineRequest>,
        val fulfillment: String,
        val storeId: Int? = null,
        val shipTo: ShippingAddressRequest? = null,
        val promoCode: String? = null,
        val payment: PaymentRequest,
        val registerId: Int? = null,
        val employeeId: Int? = null,
        val deviceId: Int? = null,
        val notes: String? = null,
    )

    private data class ProductRow(val productId: Int, val sku: String, val upc: String, val name: String, val price: BigDecimal, val isActive: Boolean)
    private data class Line(val product: ProductRow, val quantity: Int)
    private data class LocationRow(val locationId: Int, val code: String, val name: String, val type: String, val state: String)
    private data class StockRow(val productId: Int, val onHand: Int, val reserved: Int)
    private data class DeviceRow(val deviceId: Int, val customerId: Int?)
    private data class StaffCheck(val registerOk: Boolean, val employeeOk: Boolean)

    private data class ReturnableItem(
        val orderId: Int,
        val orderNumber: String,
        val orderStatus: String,
        val customerId: Int?,
        val subtotal: BigDecimal,
        val discountTotal: BigDecimal,
        val taxTotal: BigDecimal,
        val orderItemId: Int,
        val productId: Int,
        val productName: String,
        val quantity: Int,
        val lineTotal: BigDecimal,
        val alreadyReturned: Int,
        val paymentMethod: String?,
    )

    // ================================================================= Channel entry points
    @Transactional
    fun placeWebOrder(req: WebCheckoutRequest): OrderDetailDto {
        var shipTo = req.shippingAddress
        if (req.fulfillmentType == "SHIP_TO_HOME" && shipTo == null && req.shippingAddressId != null) {
            shipTo = loadSavedAddress(req.customerId, req.shippingAddressId)
        }
        return place(
            PlaceOrderCommand(
                channel = "WEB",
                customerId = req.customerId,
                lines = req.items,
                fulfillment = req.fulfillmentType,
                storeId = req.pickupStoreId,
                shipTo = shipTo,
                promoCode = req.promoCode,
                payment = req.payment,
                notes = req.notes,
            ),
        )
    }

    @Transactional
    fun placeMobileOrder(req: MobileCheckoutRequest): OrderDetailDto {
        val device = db.one<DeviceRow>(
            "SELECT device_id, customer_id FROM mobile_devices WHERE device_uuid = :deviceUuid",
            mapOf("deviceUuid" to req.deviceUuid),
        ) ?: throw ApiException.badRequest("Unknown device. Call POST /api/mobile/v1/devices before checking out.")
        if (device.customerId != null && device.customerId != req.customerId) {
            throw ApiException.badRequest("This device is signed in to a different customer account.")
        }

        var shipTo: ShippingAddressRequest? = null
        if (req.fulfillmentType == "SHIP_TO_HOME") {
            val addressId = req.shippingAddressId ?: db.one<Int>(
                "SELECT address_id FROM addresses WHERE customer_id = :customerId ORDER BY is_default DESC, address_id LIMIT 1",
                mapOf("customerId" to req.customerId),
            ) ?: throw ApiException.badRequest("The customer has no saved shipping address.")
            shipTo = loadSavedAddress(req.customerId, addressId)
        }

        return place(
            PlaceOrderCommand(
                channel = "MOBILE",
                customerId = req.customerId,
                lines = req.items,
                fulfillment = req.fulfillmentType,
                storeId = req.pickupStoreId,
                shipTo = shipTo,
                promoCode = req.promoCode,
                payment = req.payment,
                deviceId = device.deviceId,
            ),
        )
    }

    @Transactional
    fun recordInStoreSale(storeId: Int, req: InStoreSaleRequest): ReceiptDto {
        val check = db.one<StaffCheck>(
            """
            SELECT EXISTS (SELECT 1 FROM registers WHERE register_id = :registerId AND location_id = :storeId) AS register_ok,
                   EXISTS (SELECT 1 FROM employees WHERE employee_id = :employeeId AND location_id = :storeId AND is_active) AS employee_ok
            """,
            mapOf("storeId" to storeId, "registerId" to req.registerId, "employeeId" to req.employeeId),
        )!!
        if (!check.registerOk) throw ApiException.badRequest("Register ${req.registerId} does not belong to store $storeId.")
        if (!check.employeeOk) throw ApiException.badRequest("Employee ${req.employeeId} is not an active associate at store $storeId.")

        var customerId: Int? = null
        if (!req.loyaltyNumber.isNullOrBlank()) {
            customerId = db.one<Int>(
                "SELECT customer_id FROM customers WHERE loyalty_number = :loyaltyNumber",
                mapOf("loyaltyNumber" to req.loyaltyNumber.trim()),
            ) ?: throw ApiException.notFound("Loyalty number ${req.loyaltyNumber} was not found.")
        }

        val order = place(
            PlaceOrderCommand(
                channel = "IN_STORE",
                customerId = customerId,
                lines = req.items,
                fulfillment = "IN_STORE_PURCHASE",
                storeId = storeId,
                promoCode = req.promoCode,
                payment = req.payment,
                registerId = req.registerId,
                employeeId = req.employeeId,
            ),
        )

        val tendered = if (req.payment.method.uppercase() == "CASH") req.payment.amountTendered ?: order.grandTotal else order.grandTotal
        return ReceiptDto(
            order = order,
            storeName = order.locationName,
            amountTendered = tendered,
            changeDue = tendered - order.grandTotal,
        )
    }

    // ================================================================= Shared pipeline
    private fun place(cmd: PlaceOrderCommand): OrderDetailDto {
        // ---- validate request shape
        if (cmd.lines.isEmpty()) throw ApiException.badRequest("An order needs at least one item.")
        if (cmd.lines.any { it.quantity !in 1..25 }) throw ApiException.badRequest("Item quantities must be between 1 and 25.")
        val method = cmd.payment.method.uppercase()
        if (method !in PAYMENT_METHODS) throw ApiException.badRequest("Unsupported payment method '${cmd.payment.method}'.")
        if (method == "CASH" && cmd.channel != "IN_STORE") throw ApiException.badRequest("Cash is only accepted at the register.")
        if (cmd.channel != "IN_STORE" && cmd.customerId == null) throw ApiException.badRequest("customerId is required for online orders.")
        if (cmd.fulfillment !in setOf("SHIP_TO_HOME", "BUY_ONLINE_PICKUP_IN_STORE", "IN_STORE_PURCHASE")) {
            throw ApiException.badRequest("fulfillmentType must be SHIP_TO_HOME or BUY_ONLINE_PICKUP_IN_STORE.")
        }

        if (cmd.customerId != null &&
            db.one<Boolean>("SELECT EXISTS (SELECT 1 FROM customers WHERE customer_id = :id)", mapOf("id" to cmd.customerId)) != true
        ) {
            throw ApiException.notFound("Customer ${cmd.customerId} was not found.")
        }

        // ---- resolve products (by id, or by scanned SKU/UPC at the register) and merge duplicate lines
        val ids = cmd.lines.mapNotNull { it.productId }
        val codes = cmd.lines.filter { it.productId == null && !it.code.isNullOrBlank() }.map { it.code!!.trim().uppercase() }
        if (ids.size + codes.size != cmd.lines.size) throw ApiException.badRequest("Every item needs a productId (or a scanned code in store).")
        val products = db.list<ProductRow>(
            """
            SELECT product_id, sku, upc, name, COALESCE(sale_price, list_price) AS price, is_active
            FROM products WHERE product_id IN (:ids) OR upc IN (:codes) OR upper(sku) IN (:codes)
            """,
            mapOf("ids" to ids.orNoMatch(-1), "codes" to codes.orNoMatch("")),
        )

        val lines = linkedMapOf<Int, Line>()
        for (line in cmd.lines) {
            val product = if (line.productId != null) {
                products.firstOrNull { it.productId == line.productId }
            } else {
                val code = line.code!!.trim()
                products.firstOrNull { it.upc == code || it.sku.equals(code, ignoreCase = true) }
            } ?: throw ApiException.notFound("Product ${line.productId ?: line.code} was not found.")
            if (!product.isActive) throw ApiException.conflict("${product.name} is no longer available.")
            lines[product.productId] = Line(product, (lines[product.productId]?.quantity ?: 0) + line.quantity)
        }

        // ---- choose the fulfilling location
        val location: LocationRow
        val taxState: String
        if (cmd.fulfillment == "IN_STORE_PURCHASE" || cmd.fulfillment == "BUY_ONLINE_PICKUP_IN_STORE") {
            if (cmd.storeId == null) throw ApiException.badRequest("A store is required for in-store purchases and store pickup.")
            location = db.one<LocationRow>(
                "SELECT location_id, code, name, type::text AS type, state FROM locations WHERE location_id = :storeId AND type = 'STORE' AND is_active",
                mapOf("storeId" to cmd.storeId),
            ) ?: throw ApiException.notFound("Store ${cmd.storeId} was not found.")
            taxState = location.state
        } else {
            val ship = cmd.shipTo ?: throw ApiException.badRequest("A shipping address is required for ship-to-home orders.")
            if (ship.line1.isBlank() || ship.city.isBlank() || ship.state.length != 2 || ship.postalCode.isBlank()) {
                throw ApiException.badRequest("Shipping address must include line1, city, a 2-letter state and postal code.")
            }
            taxState = ship.state.uppercase()
            val warehouses = db.list<LocationRow>(
                "SELECT location_id, code, name, type::text AS type, state FROM locations WHERE type = 'WAREHOUSE' AND is_active ORDER BY location_id",
            )
            // Prefer the regional fulfillment center; fall back to any center that can ship the whole order.
            val preferred = warehouses.first { it.code.startsWith(if (taxState in WEST_STATES) "WHS-RNO" else "WHS-CMH") }
            location = warehouses.sortedBy { if (it.locationId == preferred.locationId) 0 else 1 }
                .firstOrNull { canFulfill(it.locationId, lines) } ?: preferred
        }

        // ---- lock and check inventory
        val stock = db.list<StockRow>(
            """
            SELECT product_id, quantity_on_hand AS on_hand, quantity_reserved AS reserved FROM inventory
            WHERE location_id = :locationId AND product_id IN (:productIds) FOR UPDATE
            """,
            mapOf("locationId" to location.locationId, "productIds" to lines.keys.toList()),
        ).associateBy { it.productId }
        if (cmd.channel != "IN_STORE") { // the register always sells what is physically in the customer's hands
            for ((productId, line) in lines) {
                val available = stock[productId]?.let { it.onHand - it.reserved } ?: 0
                if (available < line.quantity) {
                    throw ApiException.conflict("Only ${maxOf(available, 0)} of '${line.product.name}' available at ${location.name}.")
                }
            }
        }

        // ---- price, promotion, shipping, tax
        val subtotal = lines.values.fold(BigDecimal.ZERO) { acc, l -> acc + l.product.price * BigDecimal(l.quantity) }
        var promo: PromotionValidationResult? = null
        if (!cmd.promoCode.isNullOrBlank()) {
            promo = customers.validatePromotion(cmd.promoCode, cmd.channel, subtotal)
            if (!promo.isValid) throw ApiException.badRequest(promo.message)
        }
        val discount = promo?.discountAmount ?: BigDecimal.ZERO
        val shipping = if (cmd.fulfillment == "SHIP_TO_HOME" && promo?.freeShipping != true && subtotal - discount < FREE_SHIPPING_THRESHOLD) {
            STANDARD_SHIPPING
        } else {
            BigDecimal.ZERO
        }
        val taxRate = db.one<BigDecimal>("SELECT rate FROM tax_rates WHERE state = :taxState", mapOf("taxState" to taxState)) ?: DEFAULT_TAX_RATE
        val tax = ((subtotal - discount) * taxRate).cents()
        val grandTotal = (subtotal - discount + shipping + tax).cents()

        val tendered = cmd.payment.amountTendered
        if (method == "CASH" && tendered != null && tendered < grandTotal) {
            throw ApiException.badRequest("Cash tendered (${money(tendered)}) is less than the total (${money(grandTotal)}).")
        }

        // ---- write the order
        val orderId = db.one<Int>("SELECT nextval(pg_get_serial_sequence('orders', 'order_id'))::int")!!
        val prefix = when (cmd.channel) {
            "WEB" -> "WEB"
            "MOBILE" -> "MOB"
            else -> "POS"
        }
        val orderNumber = "$prefix-%07d".format(orderId)
        val status = if (cmd.channel == "IN_STORE") "COMPLETED" else "PAID"
        val points = if (cmd.customerId == null) 0 else grandTotal.setScale(0, RoundingMode.FLOOR).toInt()

        db.exec(
            """
            INSERT INTO orders (order_id, order_number, channel, status, fulfillment_type, customer_id, location_id, register_id, employee_id, device_id,
                                promotion_id, ship_recipient, ship_line1, ship_line2, ship_city, ship_state, ship_postal_code,
                                subtotal, discount_total, shipping_total, tax_total, grand_total, loyalty_points_earned, notes)
            VALUES (:orderId, :orderNumber, :channel::sales_channel, :status::order_status, :fulfillment::fulfillment_type, :customerId::int, :locationId,
                    :registerId::int, :employeeId::int, :deviceId::int, :promotionId::int, :recipient::text, :line1::text, :line2::text, :city::text,
                    :state::text, :postalCode::text, :subtotal, :discount, :shipping, :tax, :grandTotal, :points, :notes::text)
            """,
            mapOf(
                "orderId" to orderId,
                "orderNumber" to orderNumber,
                "channel" to cmd.channel,
                "status" to status,
                "fulfillment" to cmd.fulfillment,
                "customerId" to cmd.customerId,
                "locationId" to location.locationId,
                "registerId" to cmd.registerId,
                "employeeId" to cmd.employeeId,
                "deviceId" to cmd.deviceId,
                "promotionId" to promo?.promotionId,
                "recipient" to cmd.shipTo?.recipient,
                "line1" to cmd.shipTo?.line1,
                "line2" to cmd.shipTo?.line2,
                "city" to cmd.shipTo?.city,
                "state" to cmd.shipTo?.state?.uppercase(),
                "postalCode" to cmd.shipTo?.postalCode,
                "subtotal" to subtotal,
                "discount" to discount,
                "shipping" to shipping,
                "tax" to tax,
                "grandTotal" to grandTotal,
                "points" to points,
                "notes" to cmd.notes,
            ),
        )

        // Spread the order-level discount across lines in proportion to their value; the last line takes the remainder.
        var allocated = BigDecimal.ZERO
        val lineList = lines.values.toList()
        lineList.forEachIndexed { i, (product, qty) ->
            val gross = product.price * BigDecimal(qty)
            val lineDiscount = when {
                i == lineList.lastIndex -> discount - allocated
                subtotal.signum() == 0 -> BigDecimal.ZERO
                else -> (discount * gross).divide(subtotal, 2, RoundingMode.HALF_EVEN)
            }
            allocated += lineDiscount
            db.exec(
                """
                INSERT INTO order_items (order_id, product_id, sku, product_name, quantity, unit_price, discount_amount, line_total)
                VALUES (:orderId, :productId, :sku, :name, :qty, :price, :lineDiscount, :lineTotal)
                """,
                mapOf(
                    "orderId" to orderId,
                    "productId" to product.productId,
                    "sku" to product.sku,
                    "name" to product.name,
                    "qty" to qty,
                    "price" to product.price,
                    "lineDiscount" to lineDiscount,
                    "lineTotal" to gross - lineDiscount,
                ),
            )
        }

        val history = if (cmd.channel == "IN_STORE") {
            listOf("PAID" to "Paid at register", "COMPLETED" to "Customer took items")
        } else {
            listOf("PENDING" to "Order received via ${cmd.channel.lowercase()}", "PAID" to "Payment captured")
        }
        for ((s, note) in history) {
            db.exec(
                "INSERT INTO order_status_history (order_id, status, changed_at, note) VALUES (:orderId, :s::order_status, now(), :note)",
                mapOf("orderId" to orderId, "s" to s, "note" to note),
            )
        }

        val isCard = method in CARD_METHODS
        db.exec(
            """
            INSERT INTO payments (order_id, method, status, amount, card_brand, card_last4, transaction_ref)
            VALUES (:orderId, :method::payment_method, 'CAPTURED', :grandTotal, :cardBrand::text, :cardLast4::text, :txRef)
            """,
            mapOf(
                "orderId" to orderId,
                "method" to method,
                "grandTotal" to grandTotal,
                "cardBrand" to if (isCard) cmd.payment.cardBrand ?: "Visa" else null,
                "cardLast4" to if (isCard) cmd.payment.cardLast4 ?: "4242" else null,
                "txRef" to txRef("txn_"),
            ),
        )

        // ---- inventory movement: pickups reserve stock until hand-off; everything else leaves the shelf now
        for ((productId, line) in lines) {
            val sql = if (cmd.fulfillment == "BUY_ONLINE_PICKUP_IN_STORE") {
                "UPDATE inventory SET quantity_reserved = quantity_reserved + :qty, updated_at = now() WHERE product_id = :productId AND location_id = :locationId"
            } else {
                """
                INSERT INTO inventory (product_id, location_id, quantity_on_hand) VALUES (:productId, :locationId, 0)
                ON CONFLICT (product_id, location_id) DO UPDATE
                SET quantity_on_hand = GREATEST(0, inventory.quantity_on_hand - :qty), updated_at = now()
                """
            }
            db.exec(sql, mapOf("productId" to productId, "locationId" to location.locationId, "qty" to line.quantity))
        }

        // ---- loyalty
        if (cmd.customerId != null) updateLoyalty(cmd.customerId, points)

        log.info("Placed {} order {} for {} at {}", cmd.channel, orderNumber, money(grandTotal), location.code)
        return orders.getOrder(orderNumber)
    }

    // ================================================================= Returns (POS)
    @Transactional
    fun processInStoreReturn(storeId: Int, req: InStoreReturnRequest): ReturnDto {
        val reason = req.reason.uppercase()
        if (reason !in RETURN_REASONS) throw ApiException.badRequest("Unknown return reason '${req.reason}'.")
        if (req.quantity < 1) throw ApiException.badRequest("Quantity must be at least 1.")

        val employeeOk = db.one<Boolean>(
            "SELECT EXISTS (SELECT 1 FROM employees WHERE employee_id = :employeeId AND location_id = :storeId AND is_active)",
            mapOf("employeeId" to req.employeeId, "storeId" to storeId),
        ) == true
        if (!employeeOk) throw ApiException.badRequest("Employee ${req.employeeId} is not an active associate at store $storeId.")

        val item = db.one<ReturnableItem>(
            """
            SELECT o.order_id, o.order_number, o.status::text AS order_status, o.customer_id, o.subtotal, o.discount_total, o.tax_total,
                   oi.order_item_id, oi.product_id, oi.product_name, oi.quantity, oi.line_total,
                   COALESCE((SELECT SUM(r.quantity) FROM returns r WHERE r.order_item_id = oi.order_item_id), 0)::int AS already_returned,
                   (SELECT p.method::text FROM payments p WHERE p.order_id = o.order_id AND p.status = 'CAPTURED' ORDER BY p.payment_id LIMIT 1) AS payment_method
            FROM orders o JOIN order_items oi ON oi.order_id = o.order_id
            WHERE upper(o.order_number) = upper(:orderNumber) AND oi.order_item_id = :orderItemId
            FOR UPDATE OF o
            """,
            mapOf("orderNumber" to req.orderNumber.trim(), "orderItemId" to req.orderItemId),
        ) ?: throw ApiException.notFound("Item ${req.orderItemId} was not found on order ${req.orderNumber}.")

        if (item.orderStatus == "CANCELLED" || item.orderStatus == "PENDING") {
            throw ApiException.conflict("Order ${item.orderNumber} is ${item.orderStatus.lowercase()} and cannot be returned.")
        }
        val remaining = item.quantity - item.alreadyReturned
        if (req.quantity > remaining) throw ApiException.conflict("Only $remaining unit(s) of '${item.productName}' remain returnable.")

        // Refund the line's net price per unit plus the tax that was charged on it.
        val taxableBase = item.subtotal - item.discountTotal
        val effectiveTaxRate = if (taxableBase.signum() > 0) item.taxTotal.divide(taxableBase, 10, RoundingMode.HALF_EVEN) else BigDecimal.ZERO
        val refund = (item.lineTotal.divide(BigDecimal(item.quantity), 10, RoundingMode.HALF_EVEN) * BigDecimal(req.quantity) *
            (BigDecimal.ONE + effectiveTaxRate)).cents()

        val returnId = db.one<Int>("SELECT nextval(pg_get_serial_sequence('returns', 'return_id'))::int")!!
        val rma = "RMA-%06d".format(returnId)
        db.exec(
            """
            INSERT INTO returns (return_id, rma_number, order_id, order_item_id, location_id, quantity, reason, refund_amount, restocked)
            VALUES (:returnId, :rma, :orderId, :orderItemId, :storeId, :quantity, :reason::return_reason, :refund, :restock)
            """,
            mapOf(
                "returnId" to returnId,
                "rma" to rma,
                "orderId" to item.orderId,
                "orderItemId" to item.orderItemId,
                "storeId" to storeId,
                "quantity" to req.quantity,
                "reason" to reason,
                "refund" to refund,
                "restock" to req.restock,
            ),
        )

        if (req.restock) {
            db.exec(
                """
                INSERT INTO inventory (product_id, location_id, quantity_on_hand) VALUES (:productId, :storeId, :quantity)
                ON CONFLICT (product_id, location_id) DO UPDATE SET quantity_on_hand = inventory.quantity_on_hand + :quantity, updated_at = now()
                """,
                mapOf("productId" to item.productId, "storeId" to storeId, "quantity" to req.quantity),
            )
        }

        db.exec(
            """
            INSERT INTO payments (order_id, method, status, amount, transaction_ref)
            VALUES (:orderId, :method::payment_method, 'REFUNDED', :amount, :txRef)
            """,
            mapOf("orderId" to item.orderId, "method" to (item.paymentMethod ?: "CASH"), "amount" to refund.negate(), "txRef" to txRef("rfd_")),
        )

        val fullyReturned = db.one<Boolean>(
            """
            SELECT NOT EXISTS (
                SELECT 1 FROM order_items oi WHERE oi.order_id = :orderId
                  AND oi.quantity > COALESCE((SELECT SUM(r.quantity) FROM returns r WHERE r.order_item_id = oi.order_item_id), 0))
            """,
            mapOf("orderId" to item.orderId),
        ) == true
        val newStatus = if (fullyReturned) "REFUNDED" else "PARTIALLY_REFUNDED"
        val statusArgs = mapOf(
            "orderId" to item.orderId,
            "newStatus" to newStatus,
            "note" to "$rma: returned ${req.quantity} x ${item.productName} in store, refund ${money(refund)}",
        )
        db.exec("UPDATE orders SET status = :newStatus::order_status, updated_at = now() WHERE order_id = :orderId", statusArgs)
        db.exec(
            "INSERT INTO order_status_history (order_id, status, changed_at, note) VALUES (:orderId, :newStatus::order_status, now(), :note)",
            statusArgs,
        )

        if (item.customerId != null) updateLoyalty(item.customerId, -refund.setScale(0, RoundingMode.FLOOR).toInt())

        return db.one<ReturnDto>(
            """
            SELECT r.return_id, r.rma_number, o.order_number, r.order_item_id, oi.product_name, r.quantity, r.reason::text AS reason,
                   r.refund_amount, r.restocked, l.name AS location_name, r.created_at
            FROM returns r JOIN orders o ON o.order_id = r.order_id JOIN order_items oi ON oi.order_item_id = r.order_item_id
            LEFT JOIN locations l ON l.location_id = r.location_id WHERE r.return_id = :returnId
            """,
            mapOf("returnId" to returnId),
        )!!
    }

    // ================================================================= Helpers
    private fun canFulfill(locationId: Int, lines: Map<Int, Line>): Boolean {
        val available = db.list<StockRow>(
            """
            SELECT product_id, quantity_on_hand AS on_hand, quantity_reserved AS reserved
            FROM inventory WHERE location_id = :locationId AND product_id IN (:ids)
            """,
            mapOf("locationId" to locationId, "ids" to lines.keys.toList()),
        ).associate { it.productId to it.onHand - it.reserved }
        return lines.all { (productId, line) -> (available[productId] ?: 0) >= line.quantity }
    }

    private fun loadSavedAddress(customerId: Int, addressId: Int): ShippingAddressRequest = db.one(
        "SELECT recipient, line1, line2, city, state, postal_code FROM addresses WHERE address_id = :addressId AND customer_id = :customerId",
        mapOf("addressId" to addressId, "customerId" to customerId),
    ) ?: throw ApiException.notFound("Address $addressId was not found for customer $customerId.")

    private fun updateLoyalty(customerId: Int, pointsDelta: Int) {
        val tiers = CustomerRepository.TIERS.toMap()
        db.exec(
            """
            WITH spend AS (
                SELECT COALESCE((SELECT SUM(grand_total) FROM orders WHERE customer_id = :customerId AND status <> 'CANCELLED'), 0)
                     - COALESCE((SELECT SUM(r.refund_amount) FROM returns r JOIN orders o ON o.order_id = r.order_id WHERE o.customer_id = :customerId), 0) AS total)
            UPDATE customers SET
                loyalty_points = GREATEST(0, loyalty_points + :pointsDelta),
                loyalty_tier = (CASE WHEN spend.total >= :platinum THEN 'PLATINUM' WHEN spend.total >= :gold THEN 'GOLD'
                                     WHEN spend.total >= :silver THEN 'SILVER' ELSE 'BRONZE' END)::loyalty_tier
            FROM spend WHERE customer_id = :customerId
            """,
            mapOf(
                "customerId" to customerId,
                "pointsDelta" to pointsDelta,
                "silver" to tiers.getValue("SILVER"),
                "gold" to tiers.getValue("GOLD"),
                "platinum" to tiers.getValue("PLATINUM"),
            ),
        )
    }
}
