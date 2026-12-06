"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useCart } from "@/components/cart";
import { checkPromotion, placeOrder, type CheckoutPayload } from "@/app/actions";
import { money } from "@/lib/format";
import { useAnalytics } from "@/components/analytics";
import { useTrackOnce } from "ecom-analytics-lib/react";
import type { Customer, PromotionValidation, Store } from "@/lib/types";

const FREE_SHIPPING = 75;
const STANDARD_SHIPPING = 7.99;

export default function CheckoutForm({ customer, stores }: { customer: Customer; stores: Store[] }) {
  const { lines, subtotal, count, ready, clear } = useCart();
  const analytics = useAnalytics();
  const router = useRouter();
  const [fulfillment, setFulfillment] = useState<CheckoutPayload["fulfillmentType"]>("SHIP_TO_HOME");
  const [addressId, setAddressId] = useState(customer.addresses.find((a) => a.isDefault)?.addressId ?? customer.addresses[0]?.addressId);
  const [storeId, setStoreId] = useState(customer.homeStoreId ?? stores[0]?.locationId);
  const [payment, setPayment] = useState<CheckoutPayload["paymentMethod"]>("CREDIT_CARD");
  const [promoInput, setPromoInput] = useState("");
  const [promo, setPromo] = useState<PromotionValidation | null>(null);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useTrackOnce(
    "checkout_start",
    ready && lines.length > 0 ? { items: lines.map((l) => ({ productId: l.productId, quantity: l.quantity, price: l.price })), cartValue: subtotal, itemCount: count } : null,
    "checkout_start",
  );

  const chooseFulfillment = (type: CheckoutPayload["fulfillmentType"], pickupStoreId = storeId) => {
    setFulfillment(type);
    analytics.track("fulfillment_selected", type === "BUY_ONLINE_PICKUP_IN_STORE" && pickupStoreId ? { fulfillmentType: type, pickupStoreId } : { fulfillmentType: type });
  };
  const choosePayment = (method: CheckoutPayload["paymentMethod"]) => {
    setPayment(method);
    analytics.track("payment_method_selected", { paymentMethod: method });
  };

  if (!ready) return <p className="text-stone-500">Loading…</p>;
  if (lines.length === 0)
    return (
      <p>
        Your cart is empty. <Link href="/products" className="text-emerald-800 underline">Keep shopping</Link>.
      </p>
    );

  const discount = promo?.isValid ? promo.discountAmount : 0;
  const shipping = fulfillment === "SHIP_TO_HOME" && !(promo?.isValid && promo.freeShipping) && subtotal - discount < FREE_SHIPPING ? STANDARD_SHIPPING : 0;

  const applyPromo = () =>
    start(async () => {
      const result = await checkPromotion(promoInput, subtotal);
      setPromo(result);
      analytics.track("promo_code_applied", { code: promoInput.slice(0, 40), valid: result.isValid, discountAmount: result.discountAmount, freeShipping: result.freeShipping });
    });

  const submit = () =>
    start(async () => {
      setError(null);
      const result = await placeOrder({
        items: lines.map((l) => ({ productId: l.productId, quantity: l.quantity })),
        fulfillmentType: fulfillment,
        shippingAddressId: addressId,
        pickupStoreId: storeId ?? undefined,
        promoCode: promo?.isValid ? promo.code ?? undefined : undefined,
        paymentMethod: payment,
        cardLast4: payment === "CREDIT_CARD" || payment === "DEBIT_CARD" ? "4242" : undefined,
        notes,
      });
      if (result.error) {
        analytics.track("checkout_error", { step: "place_order", message: result.error });
        return setError(result.error);
      }
      if (result.purchase) {
        analytics.track("order_completed", result.purchase);
        void analytics.flush(); // send now: the next page may be a full navigation
      }
      clear();
      router.push(`/account/orders/${result.orderNumber}?placed=1`);
    });

  const option = (active: boolean) =>
    `flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${active ? "border-emerald-800 bg-emerald-50" : "border-stone-200 bg-white"}`;

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
      <div className="space-y-8">
        <h1 className="text-3xl font-semibold tracking-tight">Checkout</h1>

        <section>
          <h2 className="mb-3 text-lg font-semibold">1. Delivery</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={option(fulfillment === "SHIP_TO_HOME")}>
              <input type="radio" checked={fulfillment === "SHIP_TO_HOME"} onChange={() => chooseFulfillment("SHIP_TO_HOME")} />
              <span>
                <span className="font-medium">🚚 Ship to me</span>
                <span className="block text-sm text-stone-600">Free over $75, otherwise $7.99</span>
              </span>
            </label>
            <label className={option(fulfillment === "BUY_ONLINE_PICKUP_IN_STORE")}>
              <input type="radio" checked={fulfillment === "BUY_ONLINE_PICKUP_IN_STORE"} onChange={() => chooseFulfillment("BUY_ONLINE_PICKUP_IN_STORE")} />
              <span>
                <span className="font-medium">🏬 Pick up in store</span>
                <span className="block text-sm text-stone-600">Free · usually ready in 2 hours</span>
              </span>
            </label>
          </div>
          <div className="mt-4">
            {fulfillment === "SHIP_TO_HOME" ? (
              <div className="space-y-2">
                {customer.addresses.map((a) => (
                  <label key={a.addressId} className={option(addressId === a.addressId)}>
                    <input type="radio" checked={addressId === a.addressId} onChange={() => setAddressId(a.addressId)} />
                    <span className="text-sm">
                      <span className="font-medium">{a.label}</span> — {a.recipient}
                      <span className="block text-stone-600">
                        {a.line1}
                        {a.line2 ? `, ${a.line2}` : ""}, {a.city}, {a.state} {a.postalCode}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            ) : (
              <select value={storeId ?? ""} onChange={(e) => {
                  const id = Number(e.target.value);
                  setStoreId(id);
                  chooseFulfillment("BUY_ONLINE_PICKUP_IN_STORE", id);
                }} className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm">
                {stores.map((s) => (
                  <option key={s.locationId} value={s.locationId}>
                    {s.name} — {s.addressLine1}, {s.city}
                  </option>
                ))}
              </select>
            )}
          </div>
        </section>

        <section>
          <h2 className="mb-3 text-lg font-semibold">2. Payment</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                ["CREDIT_CARD", "💳 Credit card", "Demo card ending 4242"],
                ["DEBIT_CARD", "💳 Debit card", "Demo card ending 4242"],
                ["PAYPAL", "🅿️ PayPal", "You'll be charged via PayPal"],
                ["GIFT_CARD", "🎁 Gift card", "Harbor & Pine gift card"],
              ] as const
            ).map(([value, label, hint]) => (
              <label key={value} className={option(payment === value)}>
                <input type="radio" checked={payment === value} onChange={() => choosePayment(value)} />
                <span>
                  <span className="font-medium">{label}</span>
                  <span className="block text-sm text-stone-600">{hint}</span>
                </span>
              </label>
            ))}
          </div>
          <p className="mt-2 text-xs text-stone-500">This is a demo store: no real payment details are collected or charged.</p>
        </section>

        <section>
          <h2 className="mb-3 text-lg font-semibold">3. Notes (optional)</h2>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} rows={2} placeholder="Delivery instructions or a gift note" className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm" />
        </section>
      </div>

      <aside className="h-fit space-y-4 rounded-2xl border border-stone-200 bg-white p-5">
        <h2 className="text-lg font-semibold">Order summary</h2>
        <ul className="space-y-2 text-sm">
          {lines.map((l) => (
            <li key={l.productId} className="flex justify-between gap-3">
              <span className="text-stone-700">{l.quantity} × {l.name}</span>
              <span>{money(l.price * l.quantity)}</span>
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <input value={promoInput} onChange={(e) => setPromoInput(e.target.value.toUpperCase())} placeholder="Promo code" className="flex-1 rounded-lg border border-stone-300 px-3 py-2 text-sm uppercase" />
          <button onClick={applyPromo} disabled={!promoInput || pending} className="rounded-lg border border-stone-300 px-3 text-sm font-medium hover:bg-stone-100 disabled:opacity-50">Apply</button>
        </div>
        {promo && <p className={`text-xs ${promo.isValid ? "text-emerald-700" : "text-red-700"}`}>{promo.isValid ? `${promo.code}: ${promo.description}` : promo.message}</p>}
        <dl className="space-y-1.5 border-t border-stone-200 pt-3 text-sm">
          <div className="flex justify-between"><dt>Subtotal</dt><dd>{money(subtotal)}</dd></div>
          {discount > 0 && <div className="flex justify-between text-emerald-700"><dt>Discount</dt><dd>−{money(discount)}</dd></div>}
          <div className="flex justify-between"><dt>Shipping</dt><dd>{shipping ? money(shipping) : "Free"}</dd></div>
          <div className="flex justify-between text-stone-500"><dt>Estimated tax</dt><dd>Calculated on order</dd></div>
          <div className="flex justify-between border-t border-stone-200 pt-2 text-base font-semibold"><dt>Total before tax</dt><dd>{money(subtotal - discount + shipping)}</dd></div>
        </dl>
        {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        <button onClick={submit} disabled={pending} className="w-full rounded-full bg-emerald-900 py-3 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60">
          {pending ? "Placing order…" : "Place order"}
        </button>
        <p className="text-center text-xs text-stone-500">
          Signed in as {customer.firstName} {customer.lastName} · earns ~{Math.floor(subtotal - discount + shipping)} loyalty points
        </p>
      </aside>
    </div>
  );
}
