// A small runtime schema for event properties. Each field kind validates and *copies* the value,
// so unknown keys never pass through and free text is scrubbed on the way.

import { FULFILLMENT_TYPES, PAYMENT_METHODS, type EventType } from "../schema";
import { MAX_FREE_TEXT_LENGTH, scrubText } from "../scrub";

export class SpecError extends Error {}

export type Field = (value: unknown, path: string) => unknown;
export type ObjectSpec = Record<string, Field>;

const fail = (path: string, expected: string): never => {
  throw new SpecError(`${path}: expected ${expected}`);
};

export const str =
  (max = 100): Field =>
  (v, path) =>
    typeof v === "string" && v.length > 0 ? v.slice(0, max) : fail(path, "a non-empty string");

/** Free text: scrubbed of emails, phone numbers, long digit runs and addresses. */
export const text =
  (max = MAX_FREE_TEXT_LENGTH): Field =>
  (v, path) =>
    typeof v === "string" ? scrubText(v, max) : fail(path, "a string");

export const num =
  (min = 0, max = 1_000_000): Field =>
  (v, path) =>
    typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? Math.round(v * 100) / 100 : fail(path, `a number between ${min} and ${max}`);

export const int =
  (min = 0, max = 2_147_483_647): Field =>
  (v, path) =>
    typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : fail(path, `an integer between ${min} and ${max}`);

export const bool = (): Field => (v, path) => (typeof v === "boolean" ? v : fail(path, "a boolean"));

export const oneOf =
  (values: readonly string[]): Field =>
  (v, path) =>
    typeof v === "string" && values.includes(v) ? v : fail(path, `one of ${values.join(", ")}`);

export const literal =
  (value: string): Field =>
  (v, path) =>
    v === value ? v : fail(path, JSON.stringify(value));

/** Optional: missing or undefined is dropped. */
export const opt =
  (field: Field): Field & { optional: true } =>
    Object.assign((v: unknown, path: string) => field(v, path), { optional: true as const });

export const nullable =
  (field: Field): Field =>
  (v, path) =>
    v === null ? null : field(v, path);

export const obj =
  (spec: ObjectSpec): Field =>
  (v, path) => {
    if (v === null || typeof v !== "object" || Array.isArray(v)) return fail(path, "an object");
    const input = v as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [key, field] of Object.entries(spec)) {
      const value = input[key];
      if (value === undefined && (field as { optional?: boolean }).optional) continue;
      out[key] = field(value, `${path}.${key}`);
    }
    return out;
  };

export const arr =
  (item: Field, max: number): Field =>
  (v, path) => {
    if (!Array.isArray(v)) return fail(path, "an array");
    if (v.length > max) return fail(path, `at most ${max} items`);
    return v.map((x, i) => item(x, `${path}[${i}]`));
  };

/** Flat string → string map (filters), keys and values capped and scrubbed. */
export const rec =
  (maxEntries = 20): Field =>
  (v, path) => {
    if (v === null || typeof v !== "object" || Array.isArray(v)) return fail(path, "an object");
    const entries = Object.entries(v as Record<string, unknown>);
    if (entries.length > maxEntries) return fail(path, `at most ${maxEntries} entries`);
    const out: Record<string, string> = {};
    for (const [k, val] of entries) {
      if (typeof val !== "string") return fail(`${path}.${k}`, "a string");
      out[k.slice(0, 40)] = scrubText(val, 100);
    }
    return out;
  };

// ------------------------------------------------------------------ Event property specs

const price = num(0, 1_000_000);
const productId = int(1);
const cartItem = obj({ productId, quantity: int(1, 1000), price });
const cartChange: ObjectSpec = {
  productId,
  productName: opt(str(200)),
  category: opt(str()),
  price,
  quantity: int(1, 1000),
  cartValue: price,
  cartItemCount: int(0, 100_000),
};

export const EVENT_SPECS: Record<EventType, ObjectSpec> = {
  session_start: { landingPath: str(300) },
  page_view: { title: opt(text(200)) },
  identify: { customerId: int(1) },
  sign_out: {},

  search: { query: text(), resultCount: int(0, 10_000_000), filters: opt(rec()), sort: opt(str(40)), page: opt(int(1, 10_000)) },
  filter_applied: { filter: str(40), value: text(100), listId: opt(str()) },
  product_list_view: {
    listId: str(),
    listName: opt(str(200)),
    items: arr(obj({ productId, position: int(1, 10_000), price: opt(price) }), 100),
    page: opt(int(1, 10_000)),
    sort: opt(str(40)),
  },
  product_click: { listId: str(), productId, position: int(1, 10_000) },
  product_view: {
    productId,
    sku: opt(str(60)),
    productName: opt(str(200)),
    brand: opt(str()),
    category: opt(str()),
    listPrice: opt(price),
    salePrice: opt(nullable(price)),
    price,
    inStockOnline: bool(),
    onlineQuantity: opt(int(0, 10_000_000)),
    storesWithStock: opt(int(0, 10_000)),
    averageRating: opt(num(0, 5)),
    reviewCount: opt(int(0, 10_000_000)),
  },

  add_to_cart: cartChange,
  remove_from_cart: cartChange,
  cart_quantity_change: { ...cartChange, previousQuantity: int(0, 1000), newQuantity: int(0, 1000) },
  cart_view: { items: arr(cartItem, 100), cartValue: price, itemCount: int(0, 100_000) },

  checkout_start: { items: arr(cartItem, 100), cartValue: price, itemCount: int(0, 100_000) },
  fulfillment_selected: { fulfillmentType: oneOf(FULFILLMENT_TYPES), pickupStoreId: opt(int(1)) },
  promo_code_applied: { code: text(40), valid: bool(), discountAmount: price, freeShipping: opt(bool()) },
  payment_method_selected: { paymentMethod: oneOf(PAYMENT_METHODS) },
  checkout_error: { step: str(40), message: text(300) },
  order_completed: {
    orderNumber: str(40),
    items: arr(obj({ productId, quantity: int(1, 1000), unitListPrice: opt(price), unitPaidPrice: price, discountAmount: opt(price) }), 100),
    subtotal: price,
    discount: price,
    shipping: price,
    total: price,
    fulfillmentType: oneOf(FULFILLMENT_TYPES),
    pickupStoreId: opt(int(1)),
    promoCode: opt(str(40)),
    paymentMethod: oneOf(PAYMENT_METHODS),
    currency: literal("USD"),
  },

  wishlist_add: { productId, price: opt(price) },
  wishlist_remove: { productId },
};
