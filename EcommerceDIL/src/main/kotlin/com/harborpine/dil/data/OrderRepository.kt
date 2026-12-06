package com.harborpine.dil.data

import com.harborpine.dil.error.ApiException
import com.harborpine.dil.model.OrderDetailDto
import com.harborpine.dil.model.OrderItemDto
import com.harborpine.dil.model.OrderSummaryDto
import com.harborpine.dil.model.PagedResult
import com.harborpine.dil.model.PaymentDto
import com.harborpine.dil.model.ReturnDto
import com.harborpine.dil.model.ShipmentDto
import com.harborpine.dil.model.StatusHistoryDto
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import org.springframework.transaction.annotation.Transactional
import java.time.LocalDate

/** Read side of orders: history, detail, tracking, store transactions and pickups. */
@Repository
class OrderRepository(private val db: JdbcClient) {

    companion object {
        private const val ORDER_SUMMARY_SELECT = """
            SELECT o.order_id, o.order_number, o.channel::text AS channel, o.status::text AS status, o.fulfillment_type::text AS fulfillment_type,
                   o.customer_id, cu.first_name || ' ' || cu.last_name AS customer_name,
                   o.location_id, l.name AS location_name,
                   o.subtotal, o.discount_total, o.shipping_total, o.tax_total, o.grand_total, o.currency,
                   (SELECT COALESCE(SUM(quantity), 0) FROM order_items oi WHERE oi.order_id = o.order_id)::int AS item_count,
                   o.loyalty_points_earned, o.placed_at, o.updated_at
            FROM orders o
            JOIN locations l ON l.location_id = o.location_id
            LEFT JOIN customers cu ON cu.customer_id = o.customer_id
        """

        private val ORDER_DETAIL_SELECT = ORDER_SUMMARY_SELECT.replace(
            "SELECT o.order_id,",
            """SELECT pr.code AS promotion_code, o.ship_recipient, o.ship_line1, o.ship_line2, o.ship_city, o.ship_state, o.ship_postal_code,
                      o.notes, rg.register_number, e.first_name || ' ' || e.last_name AS employee_name, d.platform::text AS device_platform,
                      o.order_id,""",
        )
    }

    fun getCustomerOrders(customerId: Int, channel: String?, page: Int, pageSize: Int): PagedResult<OrderSummaryDto> {
        val p = maxOf(1, page)
        val size = pageSize.coerceIn(1, 100)
        val args = mapOf(
            "customerId" to customerId,
            "channel" to channel?.ifBlank { null }?.uppercase(),
            "limit" to size,
            "offset" to (p - 1) * size,
        )
        val where = "WHERE o.customer_id = :customerId AND (:channel::text IS NULL OR o.channel::text = :channel::text)"
        val total = db.one<Long>("SELECT COUNT(*) FROM orders o $where", args) ?: 0
        val items = db.list<OrderSummaryDto>("$ORDER_SUMMARY_SELECT $where ORDER BY o.placed_at DESC LIMIT :limit OFFSET :offset", args)
        return PagedResult(items, p, size, total)
    }

    fun getLatestOrder(customerId: Int): OrderSummaryDto? = db.one(
        "$ORDER_SUMMARY_SELECT WHERE o.customer_id = :customerId ORDER BY o.placed_at DESC LIMIT 1",
        mapOf("customerId" to customerId),
    )

    fun getOrder(orderNumber: String): OrderDetailDto {
        val order = db.one<OrderDetailDto>(
            """
            $ORDER_DETAIL_SELECT
            LEFT JOIN promotions pr ON pr.promotion_id = o.promotion_id
            LEFT JOIN registers rg ON rg.register_id = o.register_id
            LEFT JOIN employees e ON e.employee_id = o.employee_id
            LEFT JOIN mobile_devices d ON d.device_id = o.device_id
            WHERE upper(o.order_number) = upper(:orderNumber)
            """,
            mapOf("orderNumber" to orderNumber.trim()),
        ) ?: throw ApiException.notFound("Order $orderNumber was not found.")

        val args = mapOf("id" to order.orderId)
        order.items = db.list<OrderItemDto>(
            """
            SELECT oi.order_item_id, oi.product_id, oi.sku, oi.product_name, p.slug AS product_slug, c.slug AS category_slug,
                   oi.quantity, oi.unit_price, oi.discount_amount, oi.line_total,
                   COALESCE((SELECT SUM(r.quantity) FROM returns r WHERE r.order_item_id = oi.order_item_id), 0)::int AS quantity_returned
            FROM order_items oi JOIN products p ON p.product_id = oi.product_id JOIN categories c ON c.category_id = p.category_id
            WHERE oi.order_id = :id ORDER BY oi.order_item_id
            """,
            args,
        )
        order.payments = db.list<PaymentDto>(
            """
            SELECT payment_id, method::text AS method, status::text AS status, amount, card_brand, card_last4, transaction_ref, processed_at
            FROM payments WHERE order_id = :id ORDER BY processed_at, payment_id
            """,
            args,
        )
        order.shipments = db.list<ShipmentDto>(
            """
            SELECT shipment_id, carrier, service_level, tracking_number, status::text AS status, shipped_at, estimated_delivery, delivered_at
            FROM shipments WHERE order_id = :id ORDER BY shipment_id
            """,
            args,
        )
        order.statusHistory = db.list<StatusHistoryDto>(
            "SELECT status::text AS status, changed_at, note FROM order_status_history WHERE order_id = :id ORDER BY changed_at, status_history_id",
            args,
        )
        order.returns = db.list<ReturnDto>(
            """
            SELECT r.return_id, r.rma_number, o.order_number, r.order_item_id, oi.product_name, r.quantity, r.reason::text AS reason,
                   r.refund_amount, r.restocked, l.name AS location_name, r.created_at
            FROM returns r JOIN orders o ON o.order_id = r.order_id JOIN order_items oi ON oi.order_item_id = r.order_item_id
            LEFT JOIN locations l ON l.location_id = r.location_id
            WHERE r.order_id = :id ORDER BY r.created_at, r.return_id
            """,
            args,
        )
        return order
    }

    /** Ensures an order belongs to the given customer before exposing it. */
    fun getCustomerOrder(customerId: Int, orderNumber: String): OrderDetailDto {
        val order = getOrder(orderNumber)
        if (order.customerId != customerId) throw ApiException.notFound("Order $orderNumber was not found.")
        return order
    }

    fun getStoreTransactions(storeId: Int, date: LocalDate?, page: Int, pageSize: Int): PagedResult<OrderSummaryDto> {
        val p = maxOf(1, page)
        val size = pageSize.coerceIn(1, 200)
        val args = mapOf("storeId" to storeId, "date" to date, "limit" to size, "offset" to (p - 1) * size)
        val where = """
            WHERE o.location_id = :storeId AND o.channel = 'IN_STORE'
              AND (:date::date IS NULL OR (o.placed_at AT TIME ZONE l.time_zone)::date = :date::date)
        """
        val total = db.one<Long>("SELECT COUNT(*) FROM orders o JOIN locations l ON l.location_id = o.location_id $where", args) ?: 0
        val items = db.list<OrderSummaryDto>("$ORDER_SUMMARY_SELECT $where ORDER BY o.placed_at DESC LIMIT :limit OFFSET :offset", args)
        return PagedResult(items, p, size, total)
    }

    /** Buy-online-pickup-in-store orders that are waiting at the store. */
    fun getPendingPickups(storeId: Int): List<OrderSummaryDto> = db.list(
        """
        $ORDER_SUMMARY_SELECT
        WHERE o.location_id = :storeId AND o.fulfillment_type = 'BUY_ONLINE_PICKUP_IN_STORE'
          AND o.status IN ('PAID', 'PROCESSING')
        ORDER BY o.placed_at
        """,
        mapOf("storeId" to storeId),
    )

    /** Hands a pickup order to the customer: the reserved units leave the store's shelf. */
    @Transactional
    fun completePickup(storeId: Int, orderNumber: String, employeeId: Int): OrderDetailDto {
        val orderId = db.one<Int>(
            """
            UPDATE orders SET status = 'COMPLETED', employee_id = :employeeId, updated_at = now()
            WHERE upper(order_number) = upper(:orderNumber) AND location_id = :storeId
              AND fulfillment_type = 'BUY_ONLINE_PICKUP_IN_STORE' AND status IN ('PAID', 'PROCESSING')
            RETURNING order_id
            """,
            mapOf("storeId" to storeId, "orderNumber" to orderNumber.trim(), "employeeId" to employeeId),
        ) ?: throw ApiException.conflict("Order $orderNumber is not awaiting pickup at store $storeId.")

        val args = mapOf("orderId" to orderId, "storeId" to storeId)
        db.exec(
            "INSERT INTO order_status_history (order_id, status, changed_at, note) VALUES (:orderId, 'COMPLETED', now(), 'Picked up by customer')",
            args,
        )
        db.exec(
            """
            UPDATE inventory i SET quantity_on_hand = GREATEST(0, i.quantity_on_hand - oi.quantity),
                                   quantity_reserved = GREATEST(0, i.quantity_reserved - oi.quantity), updated_at = now()
            FROM order_items oi WHERE oi.order_id = :orderId AND i.product_id = oi.product_id AND i.location_id = :storeId
            """,
            args,
        )
        return getOrder(orderNumber)
    }
}
