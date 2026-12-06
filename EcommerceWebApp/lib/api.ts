import "server-only";
import type {
  Brand,
  Category,
  Customer,
  Loyalty,
  OrderDetail,
  OrderSummary,
  PagedResult,
  ProductDetail,
  ProductSummary,
  Promotion,
  PromotionValidation,
  Review,
  SessionUser,
  AdminUser,
  AdminUserDetail,
  RoleInfo,
  UserRole,
  AnalyticsOverview,
  Store,
} from "./types";

// Server-side client for the EcommerceDIL web controller. The browser never talks to the
// DIL directly: pages and server actions call it from the Next.js server.
const BASE_URL = process.env.DIL_API_URL ?? "http://localhost:5080";
const WEB_PREFIX = "/api/web/v1";
const ANALYTICS_PREFIX = "/api/analytics/v1";
const ADMIN_PREFIX = "/api/admin/v1";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function dil<T>(path: string, init?: RequestInit, prefix = WEB_PREFIX): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${prefix}${path}`, {
      ...init,
      cache: "no-store",
      headers: { "Content-Type": "application/json", Accept: "application/json", ...init?.headers },
    });
  } catch {
    throw new ApiError(503, `Cannot reach the EcommerceDIL API at ${BASE_URL}. Is it running?`);
  }
  if (res.status === 204) return undefined as T;
  if (!res.ok) {
    const problem = await res.json().catch(() => null);
    throw new ApiError(res.status, problem?.title ?? `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

const qs = (params: Record<string, string | number | boolean | undefined | null>) => {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") search.set(k, String(v));
  const s = search.toString();
  return s ? `?${s}` : "";
};

export interface ProductSearch {
  search?: string;
  category?: string;
  brand?: string;
  minPrice?: string;
  maxPrice?: string;
  onSale?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
}

export const api = {
  categories: () => dil<Category[]>("/categories"),
  brands: () => dil<Brand[]>("/brands"),
  products: (q: ProductSearch) => dil<PagedResult<ProductSummary>>(`/products${qs({ ...q })}`),
  featured: (limit = 8) => dil<ProductSummary[]>(`/products/featured${qs({ limit })}`),
  bestSellers: (limit = 8) => dil<ProductSummary[]>(`/products/best-sellers${qs({ limit })}`),
  deals: (limit = 8) => dil<ProductSummary[]>(`/products/deals${qs({ limit })}`),
  product: (slug: string) => dil<ProductDetail>(`/products/${encodeURIComponent(slug)}`),
  reviews: (productId: number, page = 1, sort?: string) =>
    dil<PagedResult<Review>>(`/products/${productId}/reviews${qs({ page, pageSize: 6, sort })}`),
  stores: () => dil<Store[]>("/stores"),
  promotions: () => dil<Promotion[]>("/promotions"),
  validatePromotion: (code: string, subtotal: number) =>
    dil<PromotionValidation>("/promotions/validate", { method: "POST", body: JSON.stringify({ code, subtotal }) }),

  /** Demo sign-in by email: customers, employees and admins. */
  userLogin: (email: string) => dil<SessionUser>("/users/login", { method: "POST", body: JSON.stringify({ email }) }),
  sessionUser: (userId: number) => dil<SessionUser>(`/users/${userId}`),
  customer: (id: number) => dil<Customer>(`/customers/${id}`),
  loyalty: (id: number) => dil<Loyalty>(`/customers/${id}/loyalty`),
  orders: (id: number, page = 1, channel?: string, pageSize = 10) =>
    dil<PagedResult<OrderSummary>>(`/customers/${id}/orders${qs({ page, channel, pageSize })}`),
  order: (id: number, orderNumber: string) => dil<OrderDetail>(`/customers/${id}/orders/${encodeURIComponent(orderNumber)}`),
  wishlist: (id: number) => dil<ProductSummary[]>(`/customers/${id}/wishlist`),
  addToWishlist: (id: number, productId: number) => dil<void>(`/customers/${id}/wishlist/${productId}`, { method: "PUT" }),
  removeFromWishlist: (id: number, productId: number) => dil<void>(`/customers/${id}/wishlist/${productId}`, { method: "DELETE" }),
  placeOrder: (body: unknown) => dil<OrderDetail>("/orders", { method: "POST", body: JSON.stringify(body) }),

  /** Behavioral events (already validated by /api/analytics) go to the DIL's channel-neutral analytics API. */
  ingestAnalytics: (batch: { events: unknown[] }) =>
    dil<{ received: number; stored: number; duplicates: number }>("/events", { method: "POST", body: JSON.stringify(batch) }, ANALYTICS_PREFIX),
  /** Aggregates for the staff dashboard; search terms need at least two sessions before they are shown. */
  analyticsOverview: (days: number) => dil<AnalyticsOverview>(`/reports/overview${qs({ days })}`, undefined, ANALYTICS_PREFIX),

  // User administration. Callers must check the session user's users.view / users.manage permission first.
  adminUsers: (q: { role?: UserRole; search?: string; page?: number; pageSize?: number }) =>
    dil<PagedResult<AdminUser>>(`/users${qs({ ...q })}`, undefined, ADMIN_PREFIX),
  adminUser: (userId: number) => dil<AdminUserDetail>(`/users/${userId}`, undefined, ADMIN_PREFIX),
  adminRoles: () => dil<RoleInfo[]>("/roles", undefined, ADMIN_PREFIX),
  changeUserRole: (userId: number, body: { role: UserRole; changedBy: string; reason?: string }) =>
    dil<AdminUserDetail>(`/users/${userId}/role`, { method: "PUT", body: JSON.stringify(body) }, ADMIN_PREFIX),
};
