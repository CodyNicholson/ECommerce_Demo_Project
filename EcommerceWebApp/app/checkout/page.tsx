import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { api } from "@/lib/api";
import { getCustomerId } from "@/lib/session";
import CheckoutForm from "./CheckoutForm";

export const metadata: Metadata = { title: "Checkout" };

export default async function CheckoutPage() {
  const customerId = await getCustomerId();
  if (!customerId) redirect("/account/login?next=/checkout");
  const [customer, stores] = await Promise.all([api.customer(customerId), api.stores()]);
  return <CheckoutForm customer={customer} stores={stores} />;
}
