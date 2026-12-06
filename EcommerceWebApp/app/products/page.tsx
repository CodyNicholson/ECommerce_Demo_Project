import type { Metadata } from "next";
import Link from "next/link";
import { api, type ProductSearch } from "@/lib/api";
import { ProductGrid } from "@/components/ProductCard";
import { Pagination } from "@/components/ui";
import { TrackSearch } from "ecom-analytics-lib/react";

export const metadata: Metadata = { title: "Shop" };

const SORTS: [string, string][] = [
  ["featured", "Featured"],
  ["best_selling", "Best selling"],
  ["rating", "Top rated"],
  ["price_asc", "Price: low to high"],
  ["price_desc", "Price: high to low"],
  ["newest", "Newest"],
];

type SearchParams = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function ProductsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const query: ProductSearch = {
    search: one(sp.search),
    category: one(sp.category),
    brand: one(sp.brand),
    minPrice: one(sp.minPrice),
    maxPrice: one(sp.maxPrice),
    onSale: one(sp.onSale),
    sort: one(sp.sort) || "featured",
    page: Number(one(sp.page)) || 1,
    pageSize: 24,
  };
  const [result, categories, brands] = await Promise.all([api.products(query), api.categories(), api.brands()]);

  const hrefWith = (changes: Partial<Record<keyof ProductSearch, string | number | undefined>>) => {
    const params = new URLSearchParams();
    const merged = { ...query, page: undefined, ...changes };
    for (const [k, v] of Object.entries(merged)) if (v !== undefined && v !== "" && !(k === "pageSize")) params.set(k, String(v));
    return `/products?${params.toString()}`;
  };

  const activeCategory = categories.flatMap((c) => [c, ...c.children]).find((c) => c.slug === query.category);
  // Analytics: what was searched, with which filters, and whether the catalog had anything.
  const filters = Object.fromEntries(
    (["category", "brand", "minPrice", "maxPrice", "onSale"] as const).filter((k) => query[k]).map((k) => [k, String(query[k])]),
  );
  const listId = query.search ? "search" : query.onSale === "true" ? "deals" : query.category ? `category:${query.category}` : "all";

  const heading = query.search ? `Results for “${query.search}”` : query.onSale === "true" ? "Deals" : activeCategory?.name ?? "All products";

  return (
    <div className="grid gap-8 lg:grid-cols-[240px_1fr]">
      <aside className="space-y-6 text-sm">
        <div>
          <p className="mb-2 font-semibold text-stone-900">Categories</p>
          <ul className="space-y-1">
            <li>
              <Link href={hrefWith({ category: undefined })} className={!query.category ? "font-semibold text-emerald-800" : "hover:underline"}>
                All products
              </Link>
            </li>
            {categories.map((c) => (
              <li key={c.slug}>
                <Link href={hrefWith({ category: c.slug })} className={query.category === c.slug ? "font-semibold text-emerald-800" : "hover:underline"}>
                  {c.name} <span className="text-stone-400">({c.productCount})</span>
                </Link>
                {(query.category === c.slug || c.children.some((s) => s.slug === query.category)) && (
                  <ul className="ml-3 mt-1 space-y-1 border-l border-stone-200 pl-3">
                    {c.children.map((s) => (
                      <li key={s.slug}>
                        <Link href={hrefWith({ category: s.slug })} className={query.category === s.slug ? "font-semibold text-emerald-800" : "text-stone-600 hover:underline"}>
                          {s.name} <span className="text-stone-400">({s.productCount})</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </div>

        <form action="/products" className="space-y-4 rounded-xl border border-stone-200 bg-white p-4">
          {query.category && <input type="hidden" name="category" value={query.category} />}
          {query.search && <input type="hidden" name="search" value={query.search} />}
          <input type="hidden" name="sort" value={query.sort} />
          <label className="block">
            <span className="font-semibold text-stone-900">Brand</span>
            <select name="brand" defaultValue={query.brand} className="mt-1 w-full rounded-md border border-stone-300 bg-white px-2 py-1.5">
              <option value="">All brands</option>
              {brands.map((b) => (
                <option key={b.brandId} value={b.name}>
                  {b.name} ({b.productCount})
                </option>
              ))}
            </select>
          </label>
          <div>
            <span className="font-semibold text-stone-900">Price</span>
            <div className="mt-1 flex items-center gap-2">
              <input name="minPrice" defaultValue={query.minPrice} placeholder="Min" inputMode="decimal" className="w-full rounded-md border border-stone-300 px-2 py-1.5" />
              <span>–</span>
              <input name="maxPrice" defaultValue={query.maxPrice} placeholder="Max" inputMode="decimal" className="w-full rounded-md border border-stone-300 px-2 py-1.5" />
            </div>
          </div>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="onSale" value="true" defaultChecked={query.onSale === "true"} />
            On sale only
          </label>
          <button className="w-full rounded-md bg-emerald-900 py-2 font-medium text-white hover:bg-emerald-800">Apply filters</button>
          <Link href="/products" className="block text-center text-xs text-stone-500 hover:underline">
            Clear all
          </Link>
        </form>
      </aside>

      <section>
        {query.search && <TrackSearch query={query.search} resultCount={result.totalCount} filters={filters} sort={query.sort} page={result.page} />}
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">{heading}</h1>
            <p className="text-sm text-stone-500">{result.totalCount} products</p>
          </div>
          <div className="flex flex-wrap gap-1 text-sm">
            {SORTS.map(([value, label]) => (
              <Link
                key={value}
                href={hrefWith({ sort: value })}
                className={`rounded-full px-3 py-1 ${query.sort === value ? "bg-emerald-900 text-white" : "border border-stone-300 bg-white hover:bg-stone-100"}`}
              >
                {label}
              </Link>
            ))}
          </div>
        </div>
        {result.items.length === 0 ? (
          <div className="rounded-xl border border-stone-200 bg-white p-10 text-center text-stone-600">
            No products match those filters. <Link href="/products" className="text-emerald-800 underline">Browse everything</Link>.
          </div>
        ) : (
          <ProductGrid products={result.items} list={{ listId, listName: query.search ? "Search results" : heading, page: result.page, sort: query.sort }} />
        )}
        <Pagination page={result.page} totalPages={result.totalPages} hrefFor={(p) => hrefWith({ page: p })} />
      </section>
    </div>
  );
}
