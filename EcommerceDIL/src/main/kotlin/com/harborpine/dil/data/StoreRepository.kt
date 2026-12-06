package com.harborpine.dil.data

import com.harborpine.dil.error.ApiException
import com.harborpine.dil.model.DailySalesSummaryDto
import com.harborpine.dil.model.EmployeeDto
import com.harborpine.dil.model.InventoryItemDto
import com.harborpine.dil.model.NamedAmountDto
import com.harborpine.dil.model.PagedResult
import com.harborpine.dil.model.RegisterDto
import com.harborpine.dil.model.StoreAvailabilityDto
import com.harborpine.dil.model.StoreDetailDto
import com.harborpine.dil.model.StoreDto
import com.harborpine.dil.model.StoreProductLookupDto
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.LocalDate
import java.time.ZoneId

/** Physical stores, warehouses, staff, registers, inventory and store reporting. */
@Repository
class StoreRepository(private val db: JdbcClient) {

    companion object {
        private const val LOCATION_COLUMNS = """
            location_id, code, name, type::text AS type, address_line1, city, state, postal_code, latitude, longitude,
            phone, opening_hours, time_zone, opened_on
        """

        /** Stores outside the GPS search have no distance. */
        private const val STORE_SELECT = "SELECT $LOCATION_COLUMNS, NULL::float8 AS distance_km FROM locations"
    }

    private data class DayTotals(val count: Long, val gross: BigDecimal, val discounts: BigDecimal, val tax: BigDecimal, val net: BigDecimal)

    fun getStores(): List<StoreDto> =
        db.list("$STORE_SELECT WHERE type = 'STORE' AND is_active ORDER BY name")

    fun getNearbyStores(lat: Double, lng: Double, radiusKm: Double): List<StoreDto> = db.list(
        """
        SELECT * FROM (
            SELECT $LOCATION_COLUMNS,
                   6371 * acos(LEAST(1.0, cos(radians(:lat)) * cos(radians(latitude::float8)) * cos(radians(longitude::float8) - radians(:lng))
                                      + sin(radians(:lat)) * sin(radians(latitude::float8)))) AS distance_km
            FROM locations WHERE type = 'STORE' AND is_active) s
        WHERE distance_km <= :radiusKm
        ORDER BY distance_km
        """,
        mapOf("lat" to lat, "lng" to lng, "radiusKm" to radiusKm),
    )

    fun getStore(storeId: Int): StoreDto =
        db.one("$STORE_SELECT WHERE location_id = :storeId AND type = 'STORE'", mapOf("storeId" to storeId))
            ?: throw ApiException.notFound("Store $storeId was not found.")

    fun getStoreDetail(storeId: Int): StoreDetailDto {
        val store = getStore(storeId)
        val args = mapOf("storeId" to storeId)
        val registers = db.list<RegisterDto>(
            "SELECT register_id, register_number, device_serial FROM registers WHERE location_id = :storeId ORDER BY register_number",
            args,
        )
        val employees = db.list<EmployeeDto>(
            """
            SELECT employee_id, employee_number, first_name, last_name, role::text AS role, hired_on, is_active
            FROM employees WHERE location_id = :storeId ORDER BY role, last_name
            """,
            args,
        )
        return StoreDetailDto(store, registers, employees)
    }

    fun getAvailability(storeId: Int, productId: Int): StoreAvailabilityDto = db.one(
        """
        SELECT l.location_id, l.code, l.name, l.city, l.state, (i.quantity_on_hand - i.quantity_reserved) AS quantity_available
        FROM inventory i JOIN locations l ON l.location_id = i.location_id
        WHERE l.location_id = :storeId AND i.product_id = :productId
        """,
        mapOf("storeId" to storeId, "productId" to productId),
    ) ?: throw ApiException.notFound("Product $productId is not stocked at store $storeId.")

    /** Price check / scan at the register by SKU or UPC. */
    fun lookupProduct(storeId: Int, code: String): StoreProductLookupDto = db.one(
        """
        SELECT p.product_id, p.sku, p.upc, p.name, b.name AS brand_name, c.name AS category_name,
               p.list_price, p.sale_price, COALESCE(p.sale_price, p.list_price) AS price,
               COALESCE(i.quantity_on_hand, 0) AS quantity_on_hand, COALESCE(i.reorder_point, 0) AS reorder_point, p.is_active
        FROM products p
        JOIN brands b ON b.brand_id = p.brand_id
        JOIN categories c ON c.category_id = p.category_id
        LEFT JOIN inventory i ON i.product_id = p.product_id AND i.location_id = :storeId
        WHERE p.upc = :code OR upper(p.sku) = upper(:code)
        """,
        mapOf("storeId" to storeId, "code" to code.trim()),
    ) ?: throw ApiException.notFound("No product matches barcode or SKU '$code'.")

    fun getInventory(storeId: Int, search: String?, lowStockOnly: Boolean, page: Int, pageSize: Int): PagedResult<InventoryItemDto> {
        getStore(storeId)
        val p = maxOf(1, page)
        val size = pageSize.coerceIn(1, 200)
        val where = """
            WHERE i.location_id = :storeId
              AND (:search::text IS NULL OR p.name ILIKE '%' || :search::text || '%' OR p.sku ILIKE '%' || :search::text || '%' OR p.upc = :search::text)
              AND (NOT :lowStockOnly OR i.quantity_on_hand <= i.reorder_point)
        """
        val args = mapOf(
            "storeId" to storeId,
            "search" to search?.trim()?.ifBlank { null },
            "lowStockOnly" to lowStockOnly,
            "limit" to size,
            "offset" to (p - 1) * size,
        )
        val total = db.one<Long>("SELECT COUNT(*) FROM inventory i JOIN products p ON p.product_id = i.product_id $where", args) ?: 0
        val items = db.list<InventoryItemDto>(
            """
            SELECT p.product_id, p.sku, p.name, c.name AS category_name, i.quantity_on_hand, i.quantity_reserved, i.reorder_point, i.updated_at
            FROM inventory i JOIN products p ON p.product_id = i.product_id JOIN categories c ON c.category_id = p.category_id
            $where
            ORDER BY (i.quantity_on_hand <= i.reorder_point) DESC, p.name
            LIMIT :limit OFFSET :offset
            """,
            args,
        )
        return PagedResult(items, p, size, total)
    }

    /** End-of-day report for a store, using the store's local calendar day (today there when no date is given). */
    fun getDailySummary(storeId: Int, date: LocalDate?): DailySalesSummaryDto {
        val store = getStore(storeId)
        val day = date ?: LocalDate.now(ZoneId.of(store.timeZone))
        val args = mapOf("storeId" to storeId, "date" to day)
        val dayFilter =
            "o.location_id = :storeId AND o.channel = 'IN_STORE' AND (o.placed_at AT TIME ZONE l.time_zone)::date = :date::date"

        val totals = db.one<DayTotals>(
            """
            SELECT COUNT(*) AS count, COALESCE(SUM(o.subtotal), 0) AS gross, COALESCE(SUM(o.discount_total), 0) AS discounts,
                   COALESCE(SUM(o.tax_total), 0) AS tax, COALESCE(SUM(o.grand_total), 0) AS net
            FROM orders o JOIN locations l ON l.location_id = o.location_id
            WHERE $dayFilter AND o.status <> 'CANCELLED'
            """,
            args,
        )!!
        val refunds = db.one<BigDecimal>(
            """
            SELECT COALESCE(SUM(r.refund_amount), 0) FROM returns r JOIN locations l ON l.location_id = r.location_id
            WHERE r.location_id = :storeId AND (r.created_at AT TIME ZONE l.time_zone)::date = :date::date
            """,
            args,
        ) ?: BigDecimal.ZERO
        val units = db.one<Long>(
            """
            SELECT COALESCE(SUM(oi.quantity), 0) FROM order_items oi JOIN orders o ON o.order_id = oi.order_id
            JOIN locations l ON l.location_id = o.location_id WHERE $dayFilter AND o.status <> 'CANCELLED'
            """,
            args,
        ) ?: 0
        val byPayment = db.list<NamedAmountDto>(
            """
            SELECT pay.method::text AS name, COUNT(*) AS count, SUM(pay.amount) AS amount
            FROM payments pay JOIN orders o ON o.order_id = pay.order_id JOIN locations l ON l.location_id = o.location_id
            WHERE $dayFilter AND pay.status = 'CAPTURED'
            GROUP BY pay.method ORDER BY amount DESC
            """,
            args,
        )
        val byEmployee = db.list<NamedAmountDto>(
            """
            SELECT e.first_name || ' ' || e.last_name AS name, COUNT(*) AS count, SUM(o.grand_total) AS amount
            FROM orders o JOIN employees e ON e.employee_id = o.employee_id JOIN locations l ON l.location_id = o.location_id
            WHERE $dayFilter AND o.status <> 'CANCELLED'
            GROUP BY e.employee_id ORDER BY amount DESC
            """,
            args,
        )
        val topProducts = db.list<NamedAmountDto>(
            """
            SELECT oi.product_name AS name, SUM(oi.quantity) AS count, SUM(oi.line_total) AS amount
            FROM order_items oi JOIN orders o ON o.order_id = oi.order_id JOIN locations l ON l.location_id = o.location_id
            WHERE $dayFilter AND o.status <> 'CANCELLED'
            GROUP BY oi.product_name ORDER BY amount DESC LIMIT 10
            """,
            args,
        )

        return DailySalesSummaryDto(
            locationId = storeId,
            storeName = store.name,
            date = day,
            transactionCount = totals.count.toInt(),
            grossSales = totals.gross,
            discounts = totals.discounts,
            tax = totals.tax,
            refunds = refunds,
            netSales = totals.net - refunds,
            averageTicket = if (totals.count == 0L) BigDecimal.ZERO else totals.net.divide(BigDecimal(totals.count), 2, RoundingMode.HALF_EVEN),
            unitsSold = units.toInt(),
            byPaymentMethod = byPayment,
            byEmployee = byEmployee,
            topProducts = topProducts,
        )
    }
}
