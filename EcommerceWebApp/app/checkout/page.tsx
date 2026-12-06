import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { api } from "@/lib/api";
import { getSessionUser } from "@/lib/session";
import { signOut } from "@/app/actions";
import CheckoutForm from "./CheckoutForm";

export const metadata: Metadata = { title: "Checkout" };

export default async function CheckoutPage() {
  const user = await getSessionUser();
  if (!user) redirect("/account/login?next=/checkout");
  if (!user.customerId)
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-stone-200 bg-white p-8 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Staff accounts can&apos;t check out</h1>
        <p className="mt-2 text-sm text-stone-600">
          You&apos;re signed in as {user.displayName}, a staff account with no customer profile. Sign in as a customer to place an order.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link href="/admin/analytics" className="rounded-full border border-stone-300 px-4 py-2 text-sm font-medium hover:border-emerald-700">
            Go to analytics
          </Link>
          <form action={signOut}>
            <button className="rounded-full bg-emerald-900 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800">Sign out</button>
          </form>
        </div>
      </div>
    );
  const [customer, stores] = await Promise.all([api.customer(user.customerId), api.stores()]);
  return <CheckoutForm customer={customer} stores={stores} />;
}
