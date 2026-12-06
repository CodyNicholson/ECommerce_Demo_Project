import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { api } from "@/lib/api";
import { getCustomerId } from "@/lib/session";
import { ChannelBadge, Pagination, StatusBadge } from "@/components/ui";
import { date, fulfillmentLabel, money } from "@/lib/format";

export const metadata: Metadata = { title: "Order history" };

const FILTERS: [string, string][] = [["", "All"], ["WEB", "🖥️ Website"], ["MOBILE", "📱 App"], ["IN_STORE", "🏬 In store"]];

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ page?: string; channel?: string }> }) {
  const customerId = await getCustomerId();
  if (!customerId) redirect("/account/login?next=/account/orders");
  const { page, channel } = await searchParams;
  const orders = await api.orders(customerId, Number(page) || 1, channel || undefined, 15);
  const href = (p: number, c = channel) => `/account/orders?${new URLSearchParams({ ...(c ? { channel: c } : {}), page: String(p) })}`;

  return (
    <div>
      <Link href="/account" className="text-sm text-stone-500 hover:underline">← My account</Link>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">Order history</h1>
      <p className="text-sm text-stone-500">Everything you&apos;ve bought from us — online, in the app, and in our stores with your rewards number.</p>
      <div className="mt-5 flex flex-wrap gap-2 text-sm">
        {FILTERS.map(([value, label]) => (
          <Link key={value} href={href(1, value)} className={`rounded-full px-3 py-1 ${(channel ?? "") === value ? "bg-emerald-900 text-white" : "border border-stone-300 bg-white"}`}>
            {label}
          </Link>
        ))}
      </div>
      <ul className="mt-6 space-y-3">
        {orders.items.map((o) => (
          <li key={o.orderId}>
            <Link href={`/account/orders/${o.orderNumber}`} className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl border border-stone-200 bg-white p-4 hover:border-emerald-700">
              <div className="min-w-36">
                <p className="font-medium text-emerald-800">{o.orderNumber}</p>
                <p className="text-xs text-stone-500">{date(o.placedAt)}</p>
              </div>
              <ChannelBadge channel={o.channel} />
              <div className="text-sm text-stone-600">
                {fulfillmentLabel[o.fulfillmentType]} · {o.locationName}
              </div>
              <div className="ml-auto flex items-center gap-4">
                <span className="text-sm text-stone-500">{o.itemCount} item{o.itemCount === 1 ? "" : "s"}</span>
                <StatusBadge status={o.status} />
                <span className="w-24 text-right font-semibold">{money(o.grandTotal)}</span>
              </div>
            </Link>
          </li>
        ))}
        {orders.items.length === 0 && <li className="rounded-2xl border border-stone-200 bg-white p-8 text-center text-stone-500">No orders yet.</li>}
      </ul>
      <Pagination page={orders.page} totalPages={orders.totalPages} hrefFor={(p) => href(p)} />
    </div>
  );
}
