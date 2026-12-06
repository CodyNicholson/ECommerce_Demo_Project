"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useCart } from "./cart";
import { toggleWishlist } from "@/app/actions";
import { useAnalytics } from "./analytics";

export function CartBadge() {
  const { count, ready } = useCart();
  return (
    <Link href="/cart" className="relative inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-medium hover:bg-emerald-800">
      <span aria-hidden>🛒</span>
      <span>Cart</span>
      {ready && count > 0 && (
        <span className="ml-0.5 rounded-full bg-amber-400 px-1.5 text-xs font-bold text-stone-900">{count}</span>
      )}
    </Link>
  );
}

interface AddToCartProduct {
  productId: number;
  slug: string;
  name: string;
  price: number;
  categorySlug: string;
  color: string | null;
  inStockOnline: boolean;
}

export function AddToCartButton({ product, withQuantity = false }: { product: AddToCartProduct; withQuantity?: boolean }) {
  const { add } = useCart();
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const { inStockOnline, ...line } = product;

  if (!inStockOnline)
    return (
      <button disabled className="w-full cursor-not-allowed rounded-lg bg-stone-200 px-4 py-2.5 text-sm font-medium text-stone-500">
        Out of stock online
      </button>
    );

  return (
    <div className="flex gap-2">
      {withQuantity && (
        <select
          value={qty}
          onChange={(e) => setQty(Number(e.target.value))}
          aria-label="Quantity"
          className="rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm"
        >
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      )}
      <button
        onClick={() => {
          add(line, qty);
          setAdded(true);
          setTimeout(() => setAdded(false), 1500);
        }}
        className="flex-1 rounded-lg bg-emerald-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-emerald-800"
      >
        {added ? "✓ Added to cart" : "Add to cart"}
      </button>
    </div>
  );
}

export function WishlistButton({ productId, price, initiallySaved, signedIn }: { productId: number; price?: number; initiallySaved: boolean; signedIn: boolean }) {
  const analytics = useAnalytics();
  const [saved, setSaved] = useState(initiallySaved);
  const [pending, start] = useTransition();
  if (!signedIn)
    return (
      <Link href="/account/login" className="text-sm text-stone-600 hover:underline">
        ♡ Sign in to save
      </Link>
    );
  return (
    <button
      disabled={pending}
      onClick={() =>
        start(async () => {
          const next = !saved;
          setSaved(next);
          const res = await toggleWishlist(productId, next);
          if (res.error) setSaved(!next);
          else if (next) analytics.track("wishlist_add", price !== undefined ? { productId, price } : { productId });
          else analytics.track("wishlist_remove", { productId });
        })
      }
      className="text-sm font-medium text-stone-700 hover:text-red-700"
    >
      {saved ? "♥ Saved to wishlist" : "♡ Save to wishlist"}
    </button>
  );
}
