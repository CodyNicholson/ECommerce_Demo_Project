package com.harborpine.dil.controller

import com.harborpine.dil.data.CustomerRepository
import com.harborpine.dil.data.OrderRepository
import com.harborpine.dil.data.StoreRepository
import com.harborpine.dil.model.CustomerDto
import com.harborpine.dil.model.DailySalesSummaryDto
import com.harborpine.dil.model.InStoreReturnRequest
import com.harborpine.dil.model.InStoreSaleRequest
import com.harborpine.dil.model.InventoryItemDto
import com.harborpine.dil.model.OrderDetailDto
import com.harborpine.dil.model.OrderSummaryDto
import com.harborpine.dil.model.PagedResult
import com.harborpine.dil.model.PromotionValidationResult
import com.harborpine.dil.model.ReceiptDto
import com.harborpine.dil.model.ReturnDto
import com.harborpine.dil.model.StoreDetailDto
import com.harborpine.dil.model.StoreProductLookupDto
import com.harborpine.dil.model.ValidatePromotionRequest
import com.harborpine.dil.service.OrderService
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.format.annotation.DateTimeFormat
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.net.URI
import java.time.LocalDate

/**
 * Point of sale #3 - the registers (POS terminals) inside physical Harbor & Pine stores.
 * Barcode lookups, loyalty lookups, recording sales, returns, store inventory,
 * buy-online-pickup-in-store hand-offs and end-of-day reporting.
 */
@RestController
@RequestMapping("${ApiRoutes.INSTORE_V1}/stores/{storeId:\\d+}", produces = [MediaType.APPLICATION_JSON_VALUE])
@Tag(name = "In-store POS")
class InStoreController(
    private val customers: CustomerRepository,
    private val orders: OrderRepository,
    private val stores: StoreRepository,
    private val orderService: OrderService,
) {
    @Operation(summary = "Store profile with its registers and staff (used when a register boots up)")
    @GetMapping
    fun getStore(@PathVariable storeId: Int): StoreDetailDto = stores.getStoreDetail(storeId)

    @Operation(summary = "Price check / scan: look up a product by UPC barcode or SKU, with on-hand quantity at this store")
    @GetMapping("/products/{code}")
    fun lookupProduct(@PathVariable storeId: Int, @PathVariable code: String): StoreProductLookupDto = stores.lookupProduct(storeId, code)

    @GetMapping("/inventory")
    fun getInventory(
        @PathVariable storeId: Int,
        @RequestParam(required = false) search: String?,
        @RequestParam(defaultValue = "false") lowStockOnly: Boolean,
        @RequestParam(defaultValue = "1") page: Int,
        @RequestParam(defaultValue = "50") pageSize: Int,
    ): PagedResult<InventoryItemDto> = stores.getInventory(storeId, search, lowStockOnly, page, pageSize)

    @Operation(summary = "Find a loyalty member at the register by loyalty number, phone or email")
    @GetMapping("/customers/lookup")
    fun lookupCustomer(
        @PathVariable storeId: Int,
        @RequestParam(required = false) loyaltyNumber: String?,
        @RequestParam(required = false) phone: String?,
        @RequestParam(required = false) email: String?,
    ): CustomerDto = customers.lookupCustomer(loyaltyNumber, phone, email)

    @PostMapping("/promotions/validate")
    fun validatePromotion(@PathVariable storeId: Int, @RequestBody request: ValidatePromotionRequest): PromotionValidationResult =
        customers.validatePromotion(request.code, "IN_STORE", request.subtotal)

    @Operation(summary = "Ring up a sale. Items can be identified by productId or by a scanned UPC/SKU code.")
    @PostMapping("/sales")
    fun recordSale(@PathVariable storeId: Int, @RequestBody request: InStoreSaleRequest): ResponseEntity<ReceiptDto> {
        val receipt = orderService.recordInStoreSale(storeId, request)
        return ResponseEntity.created(URI.create("${ApiRoutes.INSTORE_V1}/stores/$storeId/orders/${receipt.order.orderNumber}")).body(receipt)
    }

    @Operation(summary = "Transactions rung up at this store, optionally for one local calendar day (yyyy-MM-dd)")
    @GetMapping("/sales")
    fun getTransactions(
        @PathVariable storeId: Int,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) date: LocalDate?,
        @RequestParam(defaultValue = "1") page: Int,
        @RequestParam(defaultValue = "50") pageSize: Int,
    ): PagedResult<OrderSummaryDto> = orders.getStoreTransactions(storeId, date, page, pageSize)

    @Operation(summary = "Look up any order (receipt reprint, or an online order being returned in store)")
    @GetMapping("/orders/{orderNumber}")
    fun getTransaction(@PathVariable storeId: Int, @PathVariable orderNumber: String): OrderDetailDto = orders.getOrder(orderNumber)

    @Operation(summary = "Process a return at the counter. Works for in-store, web and app orders; refunds to the original tender.")
    @PostMapping("/returns")
    @ResponseStatus(HttpStatus.CREATED)
    fun processReturn(@PathVariable storeId: Int, @RequestBody request: InStoreReturnRequest): ReturnDto =
        orderService.processInStoreReturn(storeId, request)

    @Operation(summary = "Online orders waiting to be collected at this store")
    @GetMapping("/pickups")
    fun getPendingPickups(@PathVariable storeId: Int): List<OrderSummaryDto> = orders.getPendingPickups(storeId)

    @PostMapping("/pickups/{orderNumber}/complete")
    fun completePickup(@PathVariable storeId: Int, @PathVariable orderNumber: String, @RequestParam employeeId: Int): OrderDetailDto =
        orders.completePickup(storeId, orderNumber, employeeId)

    @Operation(summary = "End-of-day (Z-report) summary for a store-local calendar day; defaults to today")
    @GetMapping("/reports/daily")
    fun getDailySummary(
        @PathVariable storeId: Int,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) date: LocalDate?,
    ): DailySalesSummaryDto = stores.getDailySummary(storeId, date)
}
