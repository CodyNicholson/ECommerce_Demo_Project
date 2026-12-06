"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { api, ApiError } from "@/lib/api";
import { getCustomerId, SESSION_COOKIE } from "@/lib/session";
import type { PromotionValidation } from "@/lib/types";

// ------------------------------------------------------------------ Session
export async function signIn(_prev: { error?: string } | undefined, formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const next = String(formData.get("next") ?? "/account");
  if (!email) return { error: "Enter the email address on your account." };
  try {
    const customer = await api.login(email);
    (await cookies()).set(SESSION_COOKIE, String(customer.customerId), {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
  } catch (e) {
    return { error: e instanceof ApiError ? e.message : "Sign-in failed." };
  }
  redirect(next.startsWith("/") ? next : "/account");
}

export async function signOut() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/");
}

// ------------------------------------------------------------------ Wishlist
export async function toggleWishlist(productId: number, add: boolean) {
  const customerId = await getCustomerId();
  if (!customerId) return { error: "Sign in to save items." };
  if (add) await api.addToWishlist(customerId, productId);
  else await api.removeFromWishlist(customerId, productId);
  revalidatePath("/account");
  return { ok: true };
}

// ------------------------------------------------------------------ Checkout
export async function checkPromotion(code: string, subtotal: number): Promise<PromotionValidation> {
  try {
    return await api.validatePromotion(code, subtotal);
  } catch (e) {
    return { isValid: false, message: e instanceof Error ? e.message : "Could not check that code.", code: null, description: null, discountAmount: 0, freeShipping: false };
  }
}

export interface CheckoutPayload {
  items: { productId: number; quantity: number }[];
  fulfillmentType: "SHIP_TO_HOME" | "BUY_ONLINE_PICKUP_IN_STORE";
  shippingAddressId?: number;
  pickupStoreId?: number;
  promoCode?: string;
  paymentMethod: "CREDIT_CARD" | "DEBIT_CARD" | "PAYPAL" | "GIFT_CARD";
  cardLast4?: string;
  notes?: string;
}

export async function placeOrder(payload: CheckoutPayload): Promise<{ orderNumber?: string; error?: string }> {
  const customerId = await getCustomerId();
  if (!customerId) return { error: "Your session expired. Please sign in again." };
  try {
    const order = await api.placeOrder({
      customerId,
      items: payload.items,
      fulfillmentType: payload.fulfillmentType,
      shippingAddressId: payload.fulfillmentType === "SHIP_TO_HOME" ? payload.shippingAddressId : undefined,
      pickupStoreId: payload.fulfillmentType === "BUY_ONLINE_PICKUP_IN_STORE" ? payload.pickupStoreId : undefined,
      promoCode: payload.promoCode || undefined,
      notes: payload.notes || undefined,
      payment: {
        method: payload.paymentMethod,
        // Demo only: the storefront never collects real card numbers. A real checkout would send a
        // tokenized payment method from the payment provider's hosted fields instead.
        cardBrand: payload.paymentMethod.endsWith("_CARD") && payload.paymentMethod !== "GIFT_CARD" ? "Visa" : undefined,
        cardLast4: payload.cardLast4,
      },
    });
    revalidatePath("/account");
    return { orderNumber: order.orderNumber };
  } catch (e) {
    return { error: e instanceof ApiError ? e.message : "Checkout failed. Please try again." };
  }
}
