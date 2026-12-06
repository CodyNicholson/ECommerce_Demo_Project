import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { api } from "@/lib/api";
import { getCustomerId } from "@/lib/session";
import { signOut } from "@/app/actions";
import { ProductGrid } from "@/components/ProductCard";
import { ChannelBadge, SectionHeading, StatusBadge } from "@/components/ui";
import { date, money } from "@/lib/format";

export const metadata: Metadata = { title: "My account" };

const tierStyles: Record<string, string> = {
  BRONZE: "from-amber-700 to-amber-900",
  SILVER: "from-slate-400 to-slate-600",
  GOLD: "from-amber-400 to-amber-600",
  PLATINUM: "from-stone-700 to-stone-950",
};

export default async function AccountPage() {
  const customerId = await getCustomerId();
  if (!customerId) redirect("/account/login");
  const [customer, loyalty, orders, wishlist] = await Promise.all([
    api.customer(customerId),
    api.loyalty(customerId),
    api.orders(customerId, 1, undefined, 5),
    api.wishlist(customerId),
  ]);

  return (
    <div className="space-y-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Hi, {customer.firstName}</h1>
          <p className="text-sm text-stone-500">Member since {date(customer.createdAt)} · {customer.email}</p>
        </div>
        <form action={signOut}>
          <button className="rounded-full border border-stone-300 px-4 py-2 text-sm hover:bg-stone-100">Sign out</button>
        </form>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div className={`rounded-2xl bg-gradient-to-br ${tierStyles[loyalty.tier]} p-6 text-white md:col-span-1`}>
          <p className="text-xs uppercase tracking-widest opacity-80">Pine Rewards</p>
          <p className="mt-1 text-2xl font-semibold">{loyalty.tier[0] + loyalty.tier.slice(1).toLowerCase()} member</p>
          <p className="mt-4 text-4xl font-semibold">{loyalty.points.toLocaleString()} <span className="text-base font-normal">pts</span></p>
          <p className="text-sm opacity-90">Worth {money(loyalty.rewardsValue)} in rewards</p>
          <p className="mt-4 font-mono text-xs opacity-80">#{loyalty.loyaltyNumber}</p>
          {loyalty.nextTier && <p className="mt-1 text-xs opacity-90">Spend {money(loyalty.spendToNextTier ?? 0)} more to reach {loyalty.nextTier.toLowerCase()}</p>}
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-6 text-sm">
          <p className="font-semibold">Profile</p>
          <dl className="mt-3 space-y-1.5">
            <div><dt className="inline text-stone-500">Name: </dt><dd className="inline">{customer.firstName} {customer.lastName}</dd></div>
            <div><dt className="inline text-stone-500">Phone: </dt><dd className="inline">{customer.phone}</dd></div>
            <div><dt className="inline text-stone-500">Home store: </dt><dd className="inline">{customer.homeStoreName ?? "—"}</dd></div>
            <div><dt className="inline text-stone-500">Lifetime spend: </dt><dd className="inline">{money(loyalty.lifetimeSpend)}</dd></div>
            <div><dt className="inline text-stone-500">Marketing emails: </dt><dd className="inline">{customer.marketingOptIn ? "Subscribed" : "Not subscribed"}</dd></div>
          </dl>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-6 text-sm">
          <p className="font-semibold">Saved addresses</p>
          <ul className="mt-3 space-y-3">
            {customer.addresses.map((a) => (
              <li key={a.addressId}>
                <span className="font-medium">{a.label}</span> {a.isDefault && <span className="text-xs text-emerald-700">(default)</span>}
                <span className="block text-stone-600">{a.line1}{a.line2 ? `, ${a.line2}` : ""}, {a.city}, {a.state} {a.postalCode}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <section>
        <SectionHeading title="Recent orders" href="/account/orders" linkText={`All ${orders.totalCount} orders`} />
        <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-stone-50 text-left text-stone-500">
              <tr>
                <th className="px-4 py-2 font-medium">Order</th>
                <th className="px-4 py-2 font-medium">Date</th>
                <th className="hidden px-4 py-2 font-medium sm:table-cell">Purchased via</th>
                <th className="px-4 py-2 font-medium">Status</th>
                <th className="px-4 py-2 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {orders.items.map((o) => (
                <tr key={o.orderId} className="hover:bg-stone-50">
                  <td className="px-4 py-3"><Link href={`/account/orders/${o.orderNumber}`} className="font-medium text-emerald-800 hover:underline">{o.orderNumber}</Link></td>
                  <td className="px-4 py-3">{date(o.placedAt)}</td>
                  <td className="hidden px-4 py-3 sm:table-cell"><ChannelBadge channel={o.channel} /></td>
                  <td className="px-4 py-3"><StatusBadge status={o.status} /></td>
                  <td className="px-4 py-3 text-right">{money(o.grandTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {wishlist.length > 0 && (
        <section>
          <SectionHeading title="Your wishlist" />
          <ProductGrid products={wishlist} />
        </section>
      )}
    </div>
  );
}
