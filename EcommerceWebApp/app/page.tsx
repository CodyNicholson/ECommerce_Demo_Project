import Link from "next/link";
import { api } from "@/lib/api";
import { ProductGrid } from "@/components/ProductCard";
import { categoryGlyph } from "@/components/ProductImage";
import { SectionHeading } from "@/components/ui";

export default async function Home() {
  const [categories, featured, deals, bestSellers, promotions] = await Promise.all([
    api.categories(),
    api.featured(8),
    api.deals(4),
    api.bestSellers(8),
    api.promotions(),
  ]);

  return (
    <div className="space-y-14">
      <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-900 via-emerald-800 to-teal-700 px-8 py-14 text-white md:px-14">
        <p className="text-sm font-medium uppercase tracking-widest text-amber-300">Holiday 2026</p>
        <h1 className="mt-3 max-w-2xl text-4xl font-semibold tracking-tight md:text-5xl">Gear up for the season — at home and on the trail.</h1>
        <p className="mt-4 max-w-xl text-emerald-50">
          Shop {categories.reduce((n, c) => n + c.productCount, 0)} products from 20 brands. Order online, in the app, or visit one of our six stores.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/products" className="rounded-full bg-amber-400 px-6 py-3 text-sm font-semibold text-stone-900 hover:bg-amber-300">
            Shop all products
          </Link>
          <Link href="/products?onSale=true" className="rounded-full border border-white/40 px-6 py-3 text-sm font-semibold hover:bg-white/10">
            See deals
          </Link>
        </div>
      </section>

      <section>
        <SectionHeading title="Shop by category" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {categories.map((c) => (
            <Link
              key={c.slug}
              href={`/products?category=${c.slug}`}
              className="rounded-2xl border border-stone-200 bg-white p-5 text-center transition hover:border-emerald-700 hover:shadow-sm"
            >
              <div className="text-4xl" aria-hidden>
                {categoryGlyph(c.children[0]?.slug)}
              </div>
              <p className="mt-2 text-sm font-medium">{c.name}</p>
              <p className="text-xs text-stone-500">{c.productCount} items</p>
            </Link>
          ))}
        </div>
      </section>

      <section>
        <SectionHeading title="Staff picks" href="/products?sort=featured" />
        <ProductGrid products={featured} list={{ listId: "home:featured", listName: "Featured" }} />
      </section>

      {promotions.length > 0 && (
        <section className="grid gap-3 md:grid-cols-3">
          {promotions.slice(0, 3).map((p) => (
            <div key={p.code} className="rounded-2xl border border-dashed border-amber-500 bg-amber-50 p-5">
              <p className="font-mono text-lg font-semibold text-amber-900">{p.code}</p>
              <p className="mt-1 text-sm text-stone-700">{p.description}</p>
              {p.endsAt && <p className="mt-2 text-xs text-stone-500">Ends {new Date(p.endsAt).toLocaleDateString()}</p>}
            </div>
          ))}
        </section>
      )}

      <section>
        <SectionHeading title="Biggest markdowns" href="/products?onSale=true" />
        <ProductGrid products={deals} list={{ listId: "home:deals", listName: "Deals" }} />
      </section>

      <section>
        <SectionHeading title="Best sellers online" href="/products?sort=best_selling" />
        <ProductGrid products={bestSellers} list={{ listId: "home:best_sellers", listName: "Best sellers" }} />
      </section>
    </div>
  );
}
