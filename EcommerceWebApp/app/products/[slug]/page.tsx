import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { api, ApiError } from "@/lib/api";
import { getCustomerId } from "@/lib/session";
import ProductImage from "@/components/ProductImage";
import { ProductGrid } from "@/components/ProductCard";
import { AddToCartButton, WishlistButton } from "@/components/client";
import { TrackProductView } from "ecom-analytics-lib/react";
import { Price, SectionHeading, Stars } from "@/components/ui";
import { date } from "@/lib/format";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ reviewPage?: string; reviewSort?: string }> };

async function load(slug: string) {
  try {
    return await api.product(slug);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const product = await load((await params).slug);
  return { title: product.name, description: product.shortDescription ?? undefined };
}

export default async function ProductPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { reviewPage, reviewSort } = await searchParams;
  const product = await load(slug);
  const customerId = await getCustomerId();
  const [reviews, wishlist] = await Promise.all([
    api.reviews(product.productId, Number(reviewPage) || 1, reviewSort),
    customerId ? api.wishlist(customerId) : Promise.resolve([]),
  ]);
  const totalReviews = product.ratingBreakdown.reduce((n, b) => n + b.count, 0);
  const storesWithStock = product.storeAvailability.filter((s) => s.quantityAvailable > 0).length;

  return (
    <div className="space-y-14">
      <TrackProductView
        product={{
          productId: product.productId,
          sku: product.sku,
          productName: product.name,
          brand: product.brandName,
          category: product.categorySlug,
          listPrice: product.listPrice,
          salePrice: product.salePrice,
          price: product.price,
          inStockOnline: product.inStockOnline,
          onlineQuantity: product.onlineQuantity,
          storesWithStock,
          averageRating: product.averageRating,
          reviewCount: product.reviewCount,
        }}
      />
      <nav className="text-sm text-stone-500">
        <Link href="/products" className="hover:underline">Shop</Link>
        {product.parentCategorySlug && (
          <>
            {" / "}
            <Link href={`/products?category=${product.parentCategorySlug}`} className="hover:underline">{product.parentCategoryName}</Link>
          </>
        )}
        {" / "}
        <Link href={`/products?category=${product.categorySlug}`} className="hover:underline">{product.categoryName}</Link>
      </nav>

      <div className="grid gap-10 md:grid-cols-2">
        <ProductImage categorySlug={product.categorySlug} color={product.color} name={product.name} size="lg" />
        <div>
          <p className="text-sm font-medium uppercase tracking-wide text-stone-500">{product.brandName}</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">{product.name}</h1>
          <div className="mt-2 flex items-center gap-3 text-sm">
            <Stars rating={product.averageRating} count={product.reviewCount} />
            <span className="text-stone-400">|</span>
            <span className="text-stone-500">SKU {product.sku}</span>
          </div>
          <div className="mt-5">
            <Price price={product.price} listPrice={product.listPrice} salePrice={product.salePrice} size="lg" />
          </div>
          <p className="mt-4 text-stone-700">{product.shortDescription}</p>

          {product.color && (
            <p className="mt-4 text-sm">
              <span className="font-medium">Color:</span> {product.color}
            </p>
          )}
          {product.attributes.sizes && (
            <div className="mt-3 text-sm">
              <span className="font-medium">Sizes:</span>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {product.attributes.sizes.map((s) => (
                  <span key={s} className="rounded-md border border-stone-300 bg-white px-2.5 py-1">{s}</span>
                ))}
              </div>
            </div>
          )}

          <div className="mt-6 max-w-sm space-y-3">
            <AddToCartButton
              withQuantity
              product={{ productId: product.productId, slug: product.slug, name: product.name, price: product.price, categorySlug: product.categorySlug, color: product.color, inStockOnline: product.inStockOnline }}
            />
            <WishlistButton productId={product.productId} price={product.price} initiallySaved={wishlist.some((w) => w.productId === product.productId)} signedIn={!!customerId} />
          </div>

          <div className="mt-6 grid gap-3 rounded-xl border border-stone-200 bg-white p-4 text-sm sm:grid-cols-2">
            <div>
              <p className="font-medium">🚚 Ship to home</p>
              <p className="text-stone-600">{product.inStockOnline ? `In stock online · free over $75` : "Out of stock online"}</p>
            </div>
            <div>
              <p className="font-medium">🏬 Pick up in store</p>
              <p className="text-stone-600">Available at {storesWithStock} of {product.storeAvailability.length} stores</p>
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-10 md:grid-cols-3">
        <section className="md:col-span-2">
          <h2 className="text-xl font-semibold">About this product</h2>
          <p className="mt-3 whitespace-pre-line text-stone-700">{product.description?.split("\n\nHighlights:")[0]}</p>
          {product.attributes.features && (
            <ul className="mt-4 grid gap-2 sm:grid-cols-2">
              {product.attributes.features.map((f) => (
                <li key={f} className="flex items-center gap-2 text-sm text-stone-700">
                  <span className="text-emerald-700">✓</span> {f}
                </li>
              ))}
            </ul>
          )}
          <dl className="mt-6 grid grid-cols-2 gap-y-2 text-sm">
            <dt className="text-stone-500">Brand</dt><dd>{product.brandName}</dd>
            <dt className="text-stone-500">UPC</dt><dd className="font-mono">{product.upc}</dd>
            {product.weightKg && (<><dt className="text-stone-500">Weight</dt><dd>{product.weightKg} kg</dd></>)}
            {product.attributes.warranty && (<><dt className="text-stone-500">Warranty</dt><dd>{product.attributes.warranty}</dd></>)}
          </dl>
        </section>
        <section>
          <h2 className="text-xl font-semibold">Store availability</h2>
          <ul className="mt-3 divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white text-sm">
            {product.storeAvailability.map((s) => (
              <li key={s.locationId} className="flex justify-between gap-2 px-4 py-2.5">
                <span>{s.city}, {s.state}</span>
                <span className={s.quantityAvailable > 5 ? "text-emerald-700" : s.quantityAvailable > 0 ? "text-amber-700" : "text-stone-400"}>
                  {s.quantityAvailable > 5 ? "In stock" : s.quantityAvailable > 0 ? `Only ${s.quantityAvailable} left` : "Out of stock"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section id="reviews">
        <h2 className="text-xl font-semibold">Customer reviews</h2>
        <div className="mt-4 grid gap-8 md:grid-cols-[260px_1fr]">
          <div>
            <div className="flex items-baseline gap-2">
              <span className="text-4xl font-semibold">{product.averageRating.toFixed(1)}</span>
              <Stars rating={product.averageRating} />
            </div>
            <p className="text-sm text-stone-500">{totalReviews} reviews</p>
            <div className="mt-4 space-y-1.5">
              {product.ratingBreakdown.map((b) => (
                <div key={b.rating} className="flex items-center gap-2 text-sm">
                  <span className="w-10">{b.rating} ★</span>
                  <div className="h-2 flex-1 rounded-full bg-stone-200">
                    <div className="h-2 rounded-full bg-amber-500" style={{ width: `${totalReviews ? (b.count / totalReviews) * 100 : 0}%` }} />
                  </div>
                  <span className="w-6 text-right text-stone-500">{b.count}</span>
                </div>
              ))}
            </div>
          </div>
          <div>
            {reviews.items.length === 0 && <p className="text-stone-500">No reviews yet.</p>}
            {reviews.items.length > 0 && (
              <div className="mb-3 flex gap-2 text-sm">
                {[["", "Newest"], ["helpful", "Most helpful"], ["rating_desc", "Highest"], ["rating_asc", "Lowest"]].map(([v, l]) => (
                  <Link key={v} href={`?reviewSort=${v}#reviews`} className={`rounded-full px-3 py-1 ${(reviewSort ?? "") === v ? "bg-stone-900 text-white" : "border border-stone-300"}`}>
                    {l}
                  </Link>
                ))}
              </div>
            )}
            <ul className="space-y-4">
              {reviews.items.map((r) => (
                <li key={r.reviewId} className="rounded-xl border border-stone-200 bg-white p-4">
                  <div className="flex items-center justify-between">
                    <Stars rating={r.rating} />
                    <span className="text-xs text-stone-500">{date(r.createdAt)}</span>
                  </div>
                  <p className="mt-1 font-medium">{r.title}</p>
                  <p className="mt-1 text-sm text-stone-700">{r.body}</p>
                  <p className="mt-2 text-xs text-stone-500">
                    {r.reviewerName}
                    {r.isVerifiedPurchase && <span className="ml-2 text-emerald-700">✓ Verified purchase</span>}
                    {r.helpfulVotes > 0 && <span className="ml-2">· {r.helpfulVotes} found this helpful</span>}
                  </p>
                </li>
              ))}
            </ul>
            {reviews.totalPages > 1 && (
              <div className="mt-4 flex gap-3 text-sm">
                {reviews.page > 1 && <Link href={`?reviewPage=${reviews.page - 1}&reviewSort=${reviewSort ?? ""}#reviews`} className="text-emerald-800 hover:underline">← Newer</Link>}
                <span className="text-stone-500">Page {reviews.page} of {reviews.totalPages}</span>
                {reviews.page < reviews.totalPages && <Link href={`?reviewPage=${reviews.page + 1}&reviewSort=${reviewSort ?? ""}#reviews`} className="text-emerald-800 hover:underline">Older →</Link>}
              </div>
            )}
          </div>
        </div>
      </section>

      {product.relatedProducts.length > 0 && (
        <section>
          <SectionHeading title={`More in ${product.categoryName}`} href={`/products?category=${product.categorySlug}`} />
          <ProductGrid products={product.relatedProducts} list={{ listId: `related:${product.productId}`, listName: "You may also like" }} />
        </section>
      )}
    </div>
  );
}
