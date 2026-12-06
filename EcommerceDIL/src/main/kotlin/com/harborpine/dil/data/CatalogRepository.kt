package com.harborpine.dil.data

import com.harborpine.dil.error.ApiException
import com.harborpine.dil.model.BrandDto
import com.harborpine.dil.model.CategoryDto
import com.harborpine.dil.model.CreateReviewRequest
import com.harborpine.dil.model.PagedResult
import com.harborpine.dil.model.ProductDetailDto
import com.harborpine.dil.model.ProductQuery
import com.harborpine.dil.model.ProductSummaryDto
import com.harborpine.dil.model.RatingBucketDto
import com.harborpine.dil.model.ReviewDto
import com.harborpine.dil.model.StoreAvailabilityDto
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.dao.DuplicateKeyException
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository

/** Products, categories, brands and reviews. */
@Repository
class CatalogRepository(private val db: JdbcClient) {

    companion object {
        // Shared SELECT for product cards. Online quantity = sellable stock across fulfillment centers.
        const val PRODUCT_SUMMARY_SELECT = """
            SELECT p.product_id, p.sku, p.name, p.slug, p.short_description,
                   c.name AS category_name, c.slug AS category_slug, b.name AS brand_name,
                   p.list_price, p.sale_price, COALESCE(p.sale_price, p.list_price) AS price,
                   p.color, p.image_url, r.average_rating, r.review_count, p.is_featured,
                   COALESCE((SELECT SUM(i.quantity_on_hand - i.quantity_reserved)
                             FROM inventory i JOIN locations l ON l.location_id = i.location_id
                             WHERE l.type = 'WAREHOUSE' AND i.product_id = p.product_id), 0) AS online_quantity
            FROM products p
            JOIN categories c ON c.category_id = p.category_id
            LEFT JOIN categories pc ON pc.category_id = c.parent_id
            JOIN brands b ON b.brand_id = p.brand_id
            JOIN v_product_ratings r ON r.product_id = p.product_id
        """

        private const val PRODUCT_FILTER = """
            WHERE p.is_active
              AND (:search::text IS NULL
                   OR to_tsvector('english', p.name || ' ' || COALESCE(p.short_description, '')) @@ plainto_tsquery('english', :search::text)
                   OR p.name ILIKE '%' || :search::text || '%'
                   OR p.sku ILIKE :search::text OR p.upc = :search::text)
              AND (:category::text IS NULL OR c.slug = :category::text OR pc.slug = :category::text)
              AND (:brand::text IS NULL OR b.name ILIKE :brand::text OR lower(replace(b.name, ' ', '-')) = lower(:brand::text))
              AND (:minPrice::numeric IS NULL OR COALESCE(p.sale_price, p.list_price) >= :minPrice::numeric)
              AND (:maxPrice::numeric IS NULL OR COALESCE(p.sale_price, p.list_price) <= :maxPrice::numeric)
              AND (:onSale::boolean IS NULL OR (:onSale::boolean AND p.sale_price IS NOT NULL) OR (NOT :onSale::boolean AND p.sale_price IS NULL))
        """

        private const val REVIEW_SELECT = """
            SELECT r.review_id, r.product_id, r.rating, r.title, r.body,
                   cu.first_name || ' ' || left(cu.last_name, 1) || '.' AS reviewer_name,
                   r.is_verified_purchase, r.helpful_votes, r.created_at
            FROM product_reviews r JOIN customers cu ON cu.customer_id = r.customer_id
        """

        private fun orderBy(sort: String?) = when (sort?.lowercase()) {
            "price_asc" -> "ORDER BY price ASC, p.product_id"
            "price_desc" -> "ORDER BY price DESC, p.product_id"
            "rating" -> "ORDER BY r.average_rating DESC, r.review_count DESC, p.product_id"
            "newest" -> "ORDER BY p.created_at DESC, p.product_id"
            "name" -> "ORDER BY p.name, p.product_id"
            "best_selling" -> """
                ORDER BY (SELECT COALESCE(SUM(oi.quantity), 0) FROM order_items oi
                          JOIN orders o ON o.order_id = oi.order_id
                          WHERE oi.product_id = p.product_id AND o.placed_at > now() - interval '180 days') DESC, p.product_id
            """
            else -> "ORDER BY p.is_featured DESC, r.review_count DESC, p.product_id"
        }
    }

    fun searchProducts(q: ProductQuery): PagedResult<ProductSummaryDto> {
        val page = maxOf(1, q.page)
        val pageSize = q.pageSize.coerceIn(1, 100)
        val args = mapOf(
            "search" to q.search?.trim()?.ifBlank { null },
            "category" to q.category?.ifBlank { null },
            "brand" to q.brand?.ifBlank { null },
            "minPrice" to q.minPrice,
            "maxPrice" to q.maxPrice,
            "onSale" to q.onSale,
            "limit" to pageSize,
            "offset" to (page - 1) * pageSize,
        )
        val total = db.one<Long>(
            """
            SELECT COUNT(*) FROM products p
            JOIN categories c ON c.category_id = p.category_id
            LEFT JOIN categories pc ON pc.category_id = c.parent_id
            JOIN brands b ON b.brand_id = p.brand_id
            $PRODUCT_FILTER
            """,
            args,
        ) ?: 0
        val items = db.list<ProductSummaryDto>("$PRODUCT_SUMMARY_SELECT $PRODUCT_FILTER ${orderBy(q.sort)} LIMIT :limit OFFSET :offset", args)
        return PagedResult(items, page, pageSize, total)
    }

    fun getFeatured(limit: Int): List<ProductSummaryDto> =
        db.list("$PRODUCT_SUMMARY_SELECT WHERE p.is_active AND p.is_featured ORDER BY r.average_rating DESC LIMIT :limit", mapOf("limit" to limit))

    fun getDeals(limit: Int): List<ProductSummaryDto> = db.list(
        "$PRODUCT_SUMMARY_SELECT WHERE p.is_active AND p.sale_price IS NOT NULL ORDER BY (p.list_price - p.sale_price) / p.list_price DESC LIMIT :limit",
        mapOf("limit" to limit),
    )

    fun getBestSellers(limit: Int, days: Int, channel: String? = null): List<ProductSummaryDto> = db.list(
        """
        WITH sales AS (
            SELECT oi.product_id, SUM(oi.quantity) AS units
            FROM order_items oi JOIN orders o ON o.order_id = oi.order_id
            WHERE o.placed_at > now() - make_interval(days => :days)
              AND o.status <> 'CANCELLED'
              AND (:channel::text IS NULL OR o.channel::text = :channel::text)
            GROUP BY oi.product_id)
        $PRODUCT_SUMMARY_SELECT
        JOIN sales s ON s.product_id = p.product_id
        WHERE p.is_active
        ORDER BY s.units DESC, p.product_id
        LIMIT :limit
        """,
        mapOf("limit" to limit, "days" to days, "channel" to channel),
    )

    fun getProduct(productId: Int?, slug: String?): ProductDetailDto {
        val detailSelect = PRODUCT_SUMMARY_SELECT.replace(
            "SELECT p.product_id,",
            """SELECT p.upc, p.description, p.weight_kg, p.attributes::text AS attributes_json, p.category_id, p.brand_id,
                      pc.name AS parent_category_name, pc.slug AS parent_category_slug, p.product_id,""",
        )
        val product = db.one<ProductDetailDto>(
            "$detailSelect WHERE (:productId::int IS NULL OR p.product_id = :productId::int) AND (:slug::text IS NULL OR p.slug = :slug::text) LIMIT 1",
            mapOf("productId" to productId, "slug" to slug),
        ) ?: throw ApiException.notFound("Product '${productId ?: slug}' was not found.")

        val id = mapOf("id" to product.productId)
        product.storeAvailability = db.list<StoreAvailabilityDto>(
            """
            SELECT l.location_id, l.code, l.name, l.city, l.state, (i.quantity_on_hand - i.quantity_reserved) AS quantity_available
            FROM inventory i JOIN locations l ON l.location_id = i.location_id
            WHERE i.product_id = :id AND l.type = 'STORE' AND l.is_active
            ORDER BY l.name
            """,
            id,
        )
        product.ratingBreakdown = db.list<RatingBucketDto>(
            """
            SELECT g.rating, COUNT(r.review_id) AS count
            FROM generate_series(5, 1, -1) AS g(rating)
            LEFT JOIN product_reviews r ON r.rating = g.rating AND r.product_id = :id
            GROUP BY g.rating ORDER BY g.rating DESC
            """,
            id,
        )
        product.relatedProducts = db.list<ProductSummaryDto>(
            "$PRODUCT_SUMMARY_SELECT WHERE p.is_active AND p.category_id = :categoryId AND p.product_id <> :id ORDER BY r.average_rating DESC, p.product_id LIMIT 4",
            mapOf("categoryId" to product.categoryId, "id" to product.productId),
        )
        return product
    }

    /** Product cards for a list of ids, in the order given (used by wishlists). */
    fun getProductsByIds(ids: List<Int>): List<ProductSummaryDto> {
        if (ids.isEmpty()) return emptyList()
        val byId = db.list<ProductSummaryDto>("$PRODUCT_SUMMARY_SELECT WHERE p.product_id IN (:ids)", mapOf("ids" to ids))
            .associateBy { it.productId }
        return ids.mapNotNull { byId[it] }
    }

    fun getProductByCode(code: String): ProductDetailDto {
        val id = db.one<Int>("SELECT product_id FROM products WHERE upc = :code OR upper(sku) = upper(:code)", mapOf("code" to code.trim()))
            ?: throw ApiException.notFound("No product matches barcode or SKU '$code'.")
        return getProduct(id, null)
    }

    fun getReviews(productId: Int, page: Int, pageSize: Int, sort: String?): PagedResult<ReviewDto> {
        val p = maxOf(1, page)
        val size = pageSize.coerceIn(1, 50)
        val orderBy = when (sort) {
            "helpful" -> "r.helpful_votes DESC, r.created_at DESC"
            "rating_desc" -> "r.rating DESC, r.created_at DESC"
            "rating_asc" -> "r.rating ASC, r.created_at DESC"
            else -> "r.created_at DESC"
        }
        val total = db.one<Long>("SELECT COUNT(*) FROM product_reviews WHERE product_id = :productId", mapOf("productId" to productId)) ?: 0
        val items = db.list<ReviewDto>(
            "$REVIEW_SELECT WHERE r.product_id = :productId ORDER BY $orderBy LIMIT :limit OFFSET :offset",
            mapOf("productId" to productId, "limit" to size, "offset" to (p - 1) * size),
        )
        return PagedResult(items, p, size, total)
    }

    fun addReview(productId: Int, req: CreateReviewRequest): ReviewDto {
        if (req.rating !in 1..5) throw ApiException.badRequest("Rating must be between 1 and 5.")
        val verified = db.one<Boolean>(
            """
            SELECT EXISTS (SELECT 1 FROM order_items oi JOIN orders o ON o.order_id = oi.order_id
                           WHERE o.customer_id = :customerId AND oi.product_id = :productId AND o.status <> 'CANCELLED')
            """,
            mapOf("customerId" to req.customerId, "productId" to productId),
        ) ?: false
        val id = try {
            db.one<Int>(
                """
                INSERT INTO product_reviews (product_id, customer_id, rating, title, body, is_verified_purchase)
                VALUES (:productId, :customerId, :rating, :title, :body, :verified)
                RETURNING review_id
                """,
                mapOf("productId" to productId, "customerId" to req.customerId, "rating" to req.rating, "title" to req.title, "body" to req.body, "verified" to verified),
            )!!
        } catch (_: DuplicateKeyException) {
            throw ApiException.conflict("This customer has already reviewed this product.")
        } catch (_: DataIntegrityViolationException) {
            throw ApiException.notFound("Product or customer not found.")
        }
        return db.one<ReviewDto>("$REVIEW_SELECT WHERE r.review_id = :id", mapOf("id" to id))!!
    }

    fun getCategoryTree(): List<CategoryDto> {
        val rows = db.list<CategoryDto>(
            """
            SELECT c.category_id, c.parent_id, c.name, c.slug, c.description, c.display_order,
                   (SELECT COUNT(*) FROM products p WHERE p.category_id = c.category_id AND p.is_active) AS product_count
            FROM categories c ORDER BY c.display_order, c.name
            """,
        )
        val byId = rows.associateBy { it.categoryId }
        rows.filter { it.parentId != null }.forEach { child ->
            val parent = byId.getValue(child.parentId!!)
            parent.children.add(child)
            parent.productCount += child.productCount
        }
        return rows.filter { it.parentId == null }
    }

    fun getBrands(): List<BrandDto> = db.list(
        """
        SELECT b.brand_id, b.name, b.country, COUNT(p.product_id) AS product_count
        FROM brands b LEFT JOIN products p ON p.brand_id = b.brand_id AND p.is_active
        GROUP BY b.brand_id ORDER BY b.name
        """,
    )
}
