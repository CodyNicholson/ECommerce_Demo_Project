// Versioned event schema shared by the browser tracker, the React bindings and the server-side
// validator. Bump SCHEMA_VERSION for any breaking change to an event's shape; the receiving
// pipeline stores the version on every row so old and new events can be told apart.

export const SCHEMA_VERSION = 1;

export type Channel = "WEB" | "MOBILE" | "IN_STORE";
export const CHANNELS: readonly Channel[] = ["WEB", "MOBILE", "IN_STORE"];

export type DeviceType = "desktop" | "tablet" | "mobile" | "unknown";
export const DEVICE_TYPES: readonly DeviceType[] = ["desktop", "tablet", "mobile", "unknown"];

export type FulfillmentType = "SHIP_TO_HOME" | "BUY_ONLINE_PICKUP_IN_STORE" | "IN_STORE_PURCHASE";
export const FULFILLMENT_TYPES: readonly FulfillmentType[] = ["SHIP_TO_HOME", "BUY_ONLINE_PICKUP_IN_STORE", "IN_STORE_PURCHASE"];

/** Payment *type* only. Card numbers, tokens and last-4 digits never belong in an analytics event. */
export type PaymentMethod = "CREDIT_CARD" | "DEBIT_CARD" | "CASH" | "PAYPAL" | "APPLE_PAY" | "GOOGLE_PAY" | "GIFT_CARD";
export const PAYMENT_METHODS: readonly PaymentMethod[] = ["CREDIT_CARD", "DEBIT_CARD", "CASH", "PAYPAL", "APPLE_PAY", "GOOGLE_PAY", "GIFT_CARD"];

// ------------------------------------------------------------------ Shared property shapes

/** A product as the shopper saw it at that moment. `price` is the price actually shown or paid, not today's price. */
export interface ProductInfo {
  productId: number;
  sku?: string;
  productName?: string;
  brand?: string;
  /** Category slug. */
  category?: string;
  listPrice?: number;
  salePrice?: number | null;
  price: number;
}

/** One product in a list impression; `position` is 1-based within the list as rendered. */
export interface ListItem {
  productId: number;
  position: number;
  price?: number;
}

export interface CartItem {
  productId: number;
  quantity: number;
  price: number;
}

export interface CartChange {
  productId: number;
  productName?: string;
  category?: string;
  price: number;
  /** Units added or removed by this change. */
  quantity: number;
  /** Cart value and unit count *after* the change. */
  cartValue: number;
  cartItemCount: number;
}

export interface OrderLine {
  productId: number;
  quantity: number;
  unitListPrice?: number;
  unitPaidPrice: number;
  discountAmount?: number;
}

export interface Utm {
  source?: string;
  medium?: string;
  campaign?: string;
  term?: string;
  content?: string;
}

// ------------------------------------------------------------------ Event catalog

export interface EventPropertiesMap {
  // Session and identity
  session_start: { landingPath: string };
  page_view: { title?: string };
  /** The shopper signed in. Carries the internal customer id only: never an email, hashed or not. */
  identify: { customerId: number };
  sign_out: Record<string, never>;

  // Search and browse
  /** `query` is free text and is scrubbed of emails, phone numbers and long digit runs on both ends. */
  search: { query: string; resultCount: number; filters?: Record<string, string>; sort?: string; page?: number };
  filter_applied: { filter: string; value: string; listId?: string };
  product_list_view: { listId: string; listName?: string; items: ListItem[]; page?: number; sort?: string };
  product_click: { listId: string; productId: number; position: number };
  product_view: ProductInfo & {
    inStockOnline: boolean;
    onlineQuantity?: number;
    /** Stores that had the product in stock when the page was viewed (availability exposure). */
    storesWithStock?: number;
    averageRating?: number;
    reviewCount?: number;
  };

  // Cart
  add_to_cart: CartChange;
  remove_from_cart: CartChange;
  cart_quantity_change: CartChange & { previousQuantity: number; newQuantity: number };
  cart_view: { items: CartItem[]; cartValue: number; itemCount: number };

  // Checkout and fulfillment
  checkout_start: { items: CartItem[]; cartValue: number; itemCount: number };
  fulfillment_selected: { fulfillmentType: FulfillmentType; pickupStoreId?: number };
  promo_code_applied: { code: string; valid: boolean; discountAmount: number; freeShipping?: boolean };
  payment_method_selected: { paymentMethod: PaymentMethod };
  checkout_error: { step: string; message: string };
  order_completed: {
    orderNumber: string;
    items: OrderLine[];
    subtotal: number;
    discount: number;
    shipping: number;
    total: number;
    fulfillmentType: FulfillmentType;
    pickupStoreId?: number;
    promoCode?: string;
    paymentMethod: PaymentMethod;
    currency: "USD";
  };

  // Engagement
  wishlist_add: { productId: number; price?: number };
  wishlist_remove: { productId: number };
}

export type EventType = keyof EventPropertiesMap;

export const EVENT_TYPES = [
  "session_start",
  "page_view",
  "identify",
  "sign_out",
  "search",
  "filter_applied",
  "product_list_view",
  "product_click",
  "product_view",
  "add_to_cart",
  "remove_from_cart",
  "cart_quantity_change",
  "cart_view",
  "checkout_start",
  "fulfillment_selected",
  "promo_code_applied",
  "payment_method_selected",
  "checkout_error",
  "order_completed",
  "wishlist_add",
  "wishlist_remove",
] as const satisfies readonly EventType[];

// Compile-time check that EVENT_TYPES lists every key of EventPropertiesMap.
type MissingEventTypes = Exclude<EventType, (typeof EVENT_TYPES)[number]>;
const _allEventTypesListed: MissingEventTypes extends never ? true : MissingEventTypes = true;
void _allEventTypesListed;

/** Free-text properties, scrubbed of PII by the tracker and again by the server validator. */
export const FREE_TEXT_FIELDS: Partial<Record<EventType, readonly string[]>> = {
  page_view: ["title"],
  search: ["query"],
  filter_applied: ["value"],
  promo_code_applied: ["code"],
  checkout_error: ["message"],
};

// ------------------------------------------------------------------ Envelope

export interface ConsentState {
  /** Analytics collection is allowed. When false the tracker sends nothing. */
  analytics: boolean;
  /** The shopper opted out of the sale/sharing of their data (explicitly or via Global Privacy Control). */
  saleOptOut: boolean;
}

export interface EventContext {
  /** Path only: query strings can carry search text and are never sent. */
  path: string;
  /** Host of an external referrer; null for internal navigation or direct visits. */
  referrerHost: string | null;
  /** First path of the session. */
  landingPath: string | null;
  utm: Utm | null;
  deviceType: DeviceType;
  /** Coarse viewport class: sm, md, lg or xl. */
  viewport: string | null;
}

export interface AnalyticsEvent<T extends EventType = EventType> {
  /** UUID; the pipeline drops duplicates by this id. */
  eventId: string;
  schemaVersion: number;
  type: T;
  /** ISO-8601 timestamp from the client clock. */
  occurredAt: string;
  anonymousId: string;
  sessionId: string;
  /** Internal customer id once signed in. Servers should overwrite it from their own session. */
  customerId: number | null;
  channel: Channel;
  context: EventContext;
  consent: ConsentState;
  properties: EventPropertiesMap[T];
}

export interface EventBatch {
  schemaVersion: number;
  sentAt: string;
  events: AnalyticsEvent[];
}
