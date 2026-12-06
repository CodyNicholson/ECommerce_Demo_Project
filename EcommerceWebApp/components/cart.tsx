"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useAnalytics } from "./analytics";

export interface CartLine {
  productId: number;
  slug: string;
  name: string;
  price: number;
  categorySlug: string;
  color: string | null;
  quantity: number;
}

interface CartContextValue {
  lines: CartLine[];
  count: number;
  subtotal: number;
  ready: boolean;
  add: (line: Omit<CartLine, "quantity">, quantity?: number) => void;
  setQuantity: (productId: number, quantity: number) => void;
  remove: (productId: number) => void;
  clear: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);
const STORAGE_KEY = "hp_cart_v1";

const MAX_QUANTITY = 25;

const totals = (lines: CartLine[]) => ({
  cartValue: Math.round(lines.reduce((s, l) => s + l.price * l.quantity, 0) * 100) / 100,
  cartItemCount: lines.reduce((n, l) => n + l.quantity, 0),
});

/**
 * Browser-side shopping cart persisted to localStorage. Prices are re-checked by the API at checkout.
 * Every change is reported to analytics here, so all add/remove buttons are covered in one place.
 */
export function CartProvider({ children }: { children: ReactNode }) {
  const analytics = useAnalytics();
  const [lines, setLines] = useState<CartLine[]>([]);
  const [ready, setReady] = useState(false);
  // Latest lines, updated synchronously on every change so rapid clicks and the analytics events
  // computed from them never work from a stale render.
  const linesRef = useRef<CartLine[]>([]);
  const commit = useCallback((next: CartLine[]) => {
    linesRef.current = next;
    setLines(next);
  }, []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate from localStorage once on mount
      if (saved) commit(JSON.parse(saved));
    } catch {
      /* ignore corrupt cart */
    }
    setReady(true);
  }, [commit]);

  useEffect(() => {
    if (ready) localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
  }, [lines, ready]);

  const add = useCallback(
    (line: Omit<CartLine, "quantity">, quantity = 1) => {
      const prev = linesRef.current;
      const existing = prev.find((l) => l.productId === line.productId);
      const next = existing
        ? prev.map((l) => (l.productId === line.productId ? { ...l, quantity: Math.min(MAX_QUANTITY, l.quantity + quantity) } : l))
        : [...prev, { ...line, quantity }];
      commit(next);
      const added = (next.find((l) => l.productId === line.productId)?.quantity ?? 0) - (existing?.quantity ?? 0);
      if (added > 0)
        analytics.track("add_to_cart", { productId: line.productId, productName: line.name, category: line.categorySlug, price: line.price, quantity: added, ...totals(next) });
    },
    [analytics, commit],
  );

  const remove = useCallback(
    (productId: number) => {
      const prev = linesRef.current;
      const line = prev.find((l) => l.productId === productId);
      if (!line) return;
      const next = prev.filter((l) => l.productId !== productId);
      commit(next);
      analytics.track("remove_from_cart", { productId, productName: line.name, category: line.categorySlug, price: line.price, quantity: line.quantity, ...totals(next) });
    },
    [analytics, commit],
  );

  const setQuantity = useCallback(
    (productId: number, quantity: number) => {
      if (quantity <= 0) return remove(productId);
      const prev = linesRef.current;
      const line = prev.find((l) => l.productId === productId);
      const newQuantity = Math.min(MAX_QUANTITY, quantity);
      if (!line || line.quantity === newQuantity) return;
      const next = prev.map((l) => (l.productId === productId ? { ...l, quantity: newQuantity } : l));
      commit(next);
      analytics.track("cart_quantity_change", {
        productId,
        productName: line.name,
        category: line.categorySlug,
        price: line.price,
        quantity: Math.abs(newQuantity - line.quantity),
        previousQuantity: line.quantity,
        newQuantity,
        ...totals(next),
      });
    },
    [analytics, commit, remove],
  );

  const clear = useCallback(() => commit([]), [commit]);

  const value = useMemo<CartContextValue>(
    () => ({
      lines,
      ready,
      count: totals(lines).cartItemCount,
      subtotal: totals(lines).cartValue,
      add,
      setQuantity,
      remove,
      clear,
    }),
    [lines, ready, add, setQuantity, remove, clear],
  );
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside <CartProvider>");
  return ctx;
}
