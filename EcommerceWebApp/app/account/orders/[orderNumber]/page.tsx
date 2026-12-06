import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { api, ApiError } from "@/lib/api";
import { getCustomerId } from "@/lib/session";
import ProductImage from "@/components/ProductImage";
import { ChannelBadge, StatusBadge } from "@/components/ui";
import { date, dateTime, fulfillmentLabel, money, titleCase } from "@/lib/format";

type Props = { params: Promise<{ orderNumber: string }>; searchParams: Promise<{ placed?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `Order ${(await params).orderNumber}` };
}

export default async function OrderPage({ params, searchParams }: Props) {
  const customerId = await getCustomerId();
  const { orderNumber } = await params;
  if (!customerId) redirect(`/account/login?next=/account/orders/${orderNumber}`);
  const { placed } = await searchParams;
  const order = await api.order(customerId, orderNumber).catch((e) => {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  });

  return (
    <div className="space-y-8">
      {placed && (
        <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-5 text-emerald-900">
          <p className="text-lg font-semibold">🎉 Thanks for your order!</p>
          <p className="text-sm">
            Order {order.orderNumber} is confirmed. You earned {order.loyaltyPointsEarned} rewards points.
            {order.fulfillmentType === "BUY_ONLINE_PICKUP_IN_STORE" && ` We'll let you know when it's ready at ${order.locationName}.`}
          </p>
        </div>
      )}
      <div>
        <Link href="/account/orders" className="text-sm text-stone-500 hover:underline">← Order history</Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-semibold tracking-tight">Order {order.orderNumber}</h1>
          <StatusBadge status={order.status} />
          <ChannelBadge channel={order.channel} />
        </div>
        <p className="mt-1 text-sm text-stone-500">Placed {dateTime(order.placedAt)}</p>
      </div>

      <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
        <div className="space-y-8">
          <section className="rounded-2xl border border-stone-200 bg-white">
            <ul className="divide-y divide-stone-100">
              {order.items.map((i) => (
                <li key={i.orderItemId} className="flex gap-4 p-4">
                  <div className="w-20 shrink-0">
                    <ProductImage categorySlug={i.categorySlug} color={i.productName.split(" - ").pop()} name={i.productName} size="sm" />
                  </div>
                  <div className="flex-1">
                    {i.productSlug ? <Link href={`/products/${i.productSlug}`} className="font-medium hover:underline">{i.productName}</Link> : <p className="font-medium">{i.productName}</p>}
                    <p className="text-xs text-stone-500">SKU {i.sku}</p>
                    <p className="mt-1 text-sm text-stone-600">{i.quantity} × {money(i.unitPrice)}{i.discountAmount > 0 && <span className="text-emerald-700"> (−{money(i.discountAmount)})</span>}</p>
                    {i.quantityReturned > 0 && <p className="mt-1 text-xs font-medium text-orange-700">{i.quantityReturned} returned</p>}
                  </div>
                  <p className="font-semibold">{money(i.lineTotal)}</p>
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h2 className="mb-3 text-lg font-semibold">Timeline</h2>
            <ol className="relative ml-2 border-l border-stone-300">
              {order.statusHistory.map((h, idx) => (
                <li key={idx} className="mb-4 ml-5">
                  <span className="absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full border-2 border-white bg-emerald-700" />
                  <p className="text-sm font-medium">{titleCase(h.status)}</p>
                  <p className="text-xs text-stone-500">{dateTime(h.changedAt)}{h.note && ` · ${h.note}`}</p>
                </li>
              ))}
            </ol>
          </section>

          {order.shipments.length > 0 && (
            <section>
              <h2 className="mb-3 text-lg font-semibold">Shipments</h2>
              {order.shipments.map((s) => (
                <div key={s.shipmentId} className="rounded-2xl border border-stone-200 bg-white p-4 text-sm">
                  <p className="font-medium">{s.carrier} {s.serviceLevel} · <span className="font-mono">{s.trackingNumber}</span></p>
                  <p className="text-stone-600">
                    {titleCase(s.status)}
                    {s.deliveredAt ? ` on ${date(s.deliveredAt)}` : s.estimatedDelivery ? ` · estimated ${date(s.estimatedDelivery)}` : ""}
                  </p>
                </div>
              ))}
            </section>
          )}

          {order.returns.length > 0 && (
            <section>
              <h2 className="mb-3 text-lg font-semibold">Returns</h2>
              <ul className="space-y-2">
                {order.returns.map((r) => (
                  <li key={r.returnId} className="rounded-2xl border border-orange-200 bg-orange-50 p-4 text-sm">
                    <p className="font-medium">{r.rmaNumber}: {r.quantity} × {r.productName}</p>
                    <p className="text-stone-700">{titleCase(r.reason)} · refunded {money(r.refundAmount)} · {r.locationName ? `returned at ${r.locationName}` : "returned by mail"} · {date(r.createdAt)}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <aside className="h-fit space-y-5 rounded-2xl border border-stone-200 bg-white p-5 text-sm">
          <div>
            <p className="font-semibold">{fulfillmentLabel[order.fulfillmentType]}</p>
            {order.fulfillmentType === "SHIP_TO_HOME" ? (
              <p className="mt-1 text-stone-600">
                {order.shipRecipient}<br />{order.shipLine1}{order.shipLine2 && <>, {order.shipLine2}</>}<br />{order.shipCity}, {order.shipState} {order.shipPostalCode}
                <span className="mt-1 block text-xs text-stone-500">Ships from {order.locationName}</span>
              </p>
            ) : (
              <p className="mt-1 text-stone-600">
                {order.locationName}
                {order.registerNumber && <span className="block text-xs text-stone-500">Register {order.registerNumber}{order.employeeName && ` · served by ${order.employeeName}`}</span>}
              </p>
            )}
            {order.devicePlatform && <p className="mt-1 text-xs text-stone-500">Ordered in the {order.devicePlatform === "IOS" ? "iOS" : "Android"} app</p>}
          </div>
          <dl className="space-y-1.5 border-t border-stone-200 pt-4">
            <div className="flex justify-between"><dt>Subtotal</dt><dd>{money(order.subtotal)}</dd></div>
            {order.discountTotal > 0 && <div className="flex justify-between text-emerald-700"><dt>Discount {order.promotionCode && `(${order.promotionCode})`}</dt><dd>−{money(order.discountTotal)}</dd></div>}
            {order.fulfillmentType === "SHIP_TO_HOME" && <div className="flex justify-between"><dt>Shipping</dt><dd>{order.shippingTotal ? money(order.shippingTotal) : "Free"}</dd></div>}
            <div className="flex justify-between"><dt>Tax</dt><dd>{money(order.taxTotal)}</dd></div>
            <div className="flex justify-between border-t border-stone-200 pt-2 text-base font-semibold"><dt>Total</dt><dd>{money(order.grandTotal)}</dd></div>
          </dl>
          <div className="border-t border-stone-200 pt-4">
            <p className="font-semibold">Payments</p>
            <ul className="mt-2 space-y-1.5">
              {order.payments.map((p) => (
                <li key={p.paymentId} className="flex justify-between gap-2">
                  <span className="text-stone-600">
                    {titleCase(p.method)}{p.cardLast4 && ` ${p.cardBrand ?? ""} ••${p.cardLast4}`}
                    {p.status !== "CAPTURED" && <span className="ml-1 text-xs">({titleCase(p.status)})</span>}
                  </span>
                  <span className={p.amount < 0 ? "text-orange-700" : ""}>{money(p.amount)}</span>
                </li>
              ))}
            </ul>
          </div>
          {order.loyaltyPointsEarned > 0 && <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">⭐ {order.loyaltyPointsEarned} Pine Rewards points earned</p>}
          {order.notes && <p className="text-xs text-stone-500">Note: {order.notes}</p>}
        </aside>
      </div>
    </div>
  );
}
