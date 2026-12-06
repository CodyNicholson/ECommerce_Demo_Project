"use client";

import Link from "next/link";
import { useCart } from "@/components/cart";
import ProductImage from "@/components/ProductImage";
import { money } from "@/lib/format";
import { useTrackOnce } from "ecom-analytics-lib/react";

const FREE_SHIPPING = 75;

export default function CartPage() {
  const { lines, subtotal, count, ready, setQuantity, remove } = useCart();
  // One cart_view per visit to the page with a non-empty cart (not on every quantity change).
  useTrackOnce(
    "cart_view",
    ready && lines.length > 0 ? { items: lines.map((l) => ({ productId: l.productId, quantity: l.quantity, price: l.price })), cartValue: subtotal, itemCount: count } : null,
    "cart_view",
  );

  if (!ready) return <p className="text-stone-500">Loading your cart…</p>;
  if (lines.length === 0)
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <p className="text-5xl" aria-hidden>🛒</p>
        <h1 className="mt-4 text-2xl font-semibold">Your cart is empty</h1>
        <Link href="/products" className="mt-6 inline-block rounded-full bg-emerald-900 px-6 py-3 text-sm font-medium text-white">
          Start shopping
        </Link>
      </div>
    );

  const remaining = FREE_SHIPPING - subtotal;
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
      <section>
        <h1 className="text-3xl font-semibold tracking-tight">Shopping cart</h1>
        <ul className="mt-6 divide-y divide-stone-200 rounded-2xl border border-stone-200 bg-white">
          {lines.map((l) => (
            <li key={l.productId} className="flex gap-4 p-4">
              <div className="w-24 shrink-0">
                <ProductImage categorySlug={l.categorySlug} color={l.color} name={l.name} size="sm" />
              </div>
              <div className="flex flex-1 flex-col">
                <Link href={`/products/${l.slug}`} className="font-medium hover:underline">{l.name}</Link>
                <p className="text-sm text-stone-500">{money(l.price)} each</p>
                <div className="mt-auto flex items-center gap-3 pt-2">
                  <select
                    value={l.quantity}
                    onChange={(e) => setQuantity(l.productId, Number(e.target.value))}
                    aria-label={`Quantity for ${l.name}`}
                    className="rounded-md border border-stone-300 bg-white px-2 py-1 text-sm"
                  >
                    {Array.from({ length: Math.max(10, l.quantity) }, (_, i) => i + 1).map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                  <button onClick={() => remove(l.productId)} className="text-sm text-stone-500 hover:text-red-700">Remove</button>
                </div>
              </div>
              <p className="font-semibold">{money(l.price * l.quantity)}</p>
            </li>
          ))}
        </ul>
      </section>
      <aside className="h-fit rounded-2xl border border-stone-200 bg-white p-5">
        <h2 className="text-lg font-semibold">Order summary</h2>
        <dl className="mt-4 space-y-2 text-sm">
          <div className="flex justify-between"><dt>Subtotal</dt><dd>{money(subtotal)}</dd></div>
          <div className="flex justify-between"><dt>Shipping</dt><dd>{remaining <= 0 ? "Free" : "Calculated at checkout"}</dd></div>
          <div className="flex justify-between"><dt>Tax</dt><dd className="text-stone-500">Calculated at checkout</dd></div>
        </dl>
        {remaining > 0 && (
          <p className="mt-4 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">Add {money(remaining)} more for free shipping, or choose free store pickup.</p>
        )}
        <Link href="/checkout" className="mt-5 block rounded-full bg-emerald-900 py-3 text-center text-sm font-semibold text-white hover:bg-emerald-800">
          Proceed to checkout
        </Link>
      </aside>
    </div>
  );
}
