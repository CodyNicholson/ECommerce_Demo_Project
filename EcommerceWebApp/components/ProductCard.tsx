import Link from "next/link";
import type { ProductSummary } from "@/lib/types";
import ProductImage from "./ProductImage";
import { Price, Stars } from "./ui";
import { AddToCartButton } from "./client";
import { TrackProductList } from "ecom-analytics-lib/react";

export default function ProductCard({ product }: { product: ProductSummary }) {
  return (
    <div className="group flex flex-col rounded-2xl border border-stone-200 bg-white p-3 transition hover:shadow-md">
      <Link href={`/products/${product.slug}`} className="block">
        <div className="relative">
          <ProductImage categorySlug={product.categorySlug} color={product.color} name={product.name} />
          {product.salePrice !== null && (
            <span className="absolute left-2 top-2 rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">Sale</span>
          )}
          {product.isFeatured && (
            <span className="absolute right-2 top-2 rounded-full bg-amber-400 px-2 py-0.5 text-xs font-semibold text-stone-900">Staff pick</span>
          )}
        </div>
        <p className="mt-3 text-xs font-medium uppercase tracking-wide text-stone-500">{product.brandName}</p>
        <h3 className="mt-0.5 line-clamp-2 min-h-[2.5rem] text-sm font-medium text-stone-900 group-hover:text-emerald-800">{product.name}</h3>
        <div className="mt-1">
          <Stars rating={product.averageRating} count={product.reviewCount} />
        </div>
        <div className="mt-1">
          <Price price={product.price} listPrice={product.listPrice} salePrice={product.salePrice} />
        </div>
      </Link>
      <div className="mt-auto pt-3">
        <AddToCartButton
          product={{
            productId: product.productId,
            slug: product.slug,
            name: product.name,
            price: product.price,
            categorySlug: product.categorySlug,
            color: product.color,
            inStockOnline: product.inStockOnline,
          }}
        />
      </div>
    </div>
  );
}

export interface ProductListInfo {
  /** Stable id for impression analytics, e.g. "category:tents", "search", "home:featured". */
  listId: string;
  listName?: string;
  page?: number;
  sort?: string;
}

export function ProductGrid({ products, list }: { products: ProductSummary[]; list?: ProductListInfo }) {
  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
      {list && <TrackProductList {...list} items={products.map((p) => ({ productId: p.productId, price: p.price }))} />}
      {products.map((p) => (
        <ProductCard key={p.productId} product={p} />
      ))}
    </div>
  );
}
