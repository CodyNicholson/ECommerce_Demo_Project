// Shapes returned by the EcommerceDIL web controller (/api/web/v1/*).

export interface PagedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
}

export interface Category {
  categoryId: number;
  parentId: number | null;
  name: string;
  slug: string;
  description: string | null;
  displayOrder: number;
  productCount: number;
  children: Category[];
}

export interface Brand {
  brandId: number;
  name: string;
  country: string | null;
  productCount: number;
}

export interface ProductSummary {
  productId: number;
  sku: string;
  name: string;
  slug: string;
  shortDescription: string | null;
  categoryName: string;
  categorySlug: string;
  brandName: string;
  listPrice: number;
  salePrice: number | null;
  price: number;
  color: string | null;
  imageUrl: string | null;
  averageRating: number;
  reviewCount: number;
  isFeatured: boolean;
  onlineQuantity: number;
  inStockOnline: boolean;
}

export interface StoreAvailability {
  locationId: number;
  code: string;
  name: string;
  city: string;
  state: string;
  quantityAvailable: number;
}

export interface ProductDetail extends ProductSummary {
  upc: string;
  description: string | null;
  weightKg: number | null;
  parentCategoryName: string | null;
  parentCategorySlug: string | null;
  attributes: { features?: string[]; sizes?: string[]; warranty?: string };
  storeAvailability: StoreAvailability[];
  relatedProducts: ProductSummary[];
  ratingBreakdown: { rating: number; count: number }[];
}

export interface Review {
  reviewId: number;
  productId: number;
  rating: number;
  title: string | null;
  body: string | null;
  reviewerName: string;
  isVerifiedPurchase: boolean;
  helpfulVotes: number;
  createdAt: string;
}

export interface Address {
  addressId: number;
  label: string;
  recipient: string;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  isDefault: boolean;
}

export interface Customer {
  customerId: number;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  loyaltyNumber: string | null;
  loyaltyTier: "BRONZE" | "SILVER" | "GOLD" | "PLATINUM";
  loyaltyPoints: number;
  marketingOptIn: boolean;
  homeStoreId: number | null;
  homeStoreName: string | null;
  createdAt: string;
  addresses: Address[];
}

export interface Loyalty {
  customerId: number;
  loyaltyNumber: string;
  tier: string;
  points: number;
  lifetimeSpend: number;
  nextTier: string | null;
  spendToNextTier: number | null;
  rewardsValue: number;
}

export type SalesChannel = "WEB" | "MOBILE" | "IN_STORE";

export interface OrderSummary {
  orderId: number;
  orderNumber: string;
  channel: SalesChannel;
  status: string;
  fulfillmentType: string;
  customerId: number | null;
  customerName: string | null;
  locationId: number;
  locationName: string;
  subtotal: number;
  discountTotal: number;
  shippingTotal: number;
  taxTotal: number;
  grandTotal: number;
  currency: string;
  itemCount: number;
  loyaltyPointsEarned: number;
  placedAt: string;
  updatedAt: string;
}

export interface OrderDetail extends OrderSummary {
  promotionCode: string | null;
  shipRecipient: string | null;
  shipLine1: string | null;
  shipLine2: string | null;
  shipCity: string | null;
  shipState: string | null;
  shipPostalCode: string | null;
  notes: string | null;
  registerNumber: number | null;
  employeeName: string | null;
  devicePlatform: string | null;
  items: {
    orderItemId: number;
    productId: number;
    sku: string;
    productName: string;
    productSlug: string | null;
    categorySlug: string | null;
    quantity: number;
    unitPrice: number;
    discountAmount: number;
    lineTotal: number;
    quantityReturned: number;
  }[];
  payments: {
    paymentId: number;
    method: string;
    status: string;
    amount: number;
    cardBrand: string | null;
    cardLast4: string | null;
    transactionRef: string;
    processedAt: string;
  }[];
  shipments: {
    shipmentId: number;
    carrier: string;
    serviceLevel: string;
    trackingNumber: string;
    status: string;
    shippedAt: string | null;
    estimatedDelivery: string | null;
    deliveredAt: string | null;
  }[];
  statusHistory: { status: string; changedAt: string; note: string | null }[];
  returns: {
    returnId: number;
    rmaNumber: string;
    productName: string;
    quantity: number;
    reason: string;
    refundAmount: number;
    locationName: string | null;
    createdAt: string;
  }[];
}

export interface Store {
  locationId: number;
  code: string;
  name: string;
  type: string;
  addressLine1: string;
  city: string;
  state: string;
  postalCode: string;
  latitude: number | null;
  longitude: number | null;
  phone: string | null;
  openingHours: string | null;
  timeZone: string;
  openedOn: string | null;
}

export interface Promotion {
  promotionId: number;
  code: string;
  description: string;
  discountType: string;
  discountValue: number;
  minSubtotal: number;
  channel: SalesChannel | null;
  startsAt: string;
  endsAt: string | null;
}

export interface PromotionValidation {
  isValid: boolean;
  message: string;
  code: string | null;
  description: string | null;
  discountAmount: number;
  freeShipping: boolean;
}

// ------------------------------------------------------------------ Accounts and roles
export type UserRole = "CUSTOMER" | "EMPLOYEE" | "ADMIN";
export type Permission = "shop.checkout" | "account.view" | "analytics.view" | "users.view" | "users.manage";

/** The signed-in account (DIL `SessionUserDto`). Staff accounts may have no customer profile. */
export interface SessionUser {
  userId: number;
  email: string;
  displayName: string;
  role: UserRole;
  permissions: Permission[];
  customerId: number | null;
  employeeId: number | null;
}

// ------------------------------------------------------------------ Analytics dashboard (DIL AnalyticsOverviewDto)
export interface AnalyticsOverview {
  days: number;
  from: string;
  to: string;
  totals: {
    sessions: number;
    visitors: number;
    signedInSessions: number;
    pageViews: number;
    productViews: number;
    searches: number;
    zeroResultSearches: number;
    orders: number;
    revenue: number;
    averageOrderValue: number | null;
    conversionRate: number | null;
    saleOptOutSessions: number;
  };
  funnel: { step: string; label: string; sessions: number }[];
  daily: { day: string; sessions: number; orders: number; revenue: number }[];
  devices: { deviceType: string; sessions: number }[];
  topSearches: SearchTerm[];
  zeroResultSearches: SearchTerm[];
  topProducts: {
    productId: number;
    productName: string;
    sku: string;
    viewSessions: number;
    addSessions: number;
    purchaseSessions: number;
    unitsPurchased: number;
    revenue: number;
  }[];
  abandonedCarts: {
    cartSessions: number;
    abandoned: number;
    abandonedValue: number;
    active: number;
    abandonmentRate: number | null;
    recent: { lastSeenAt: string; deviceType: string | null; items: number | null; cartValue: number | null }[];
  };
}

export interface SearchTerm {
  query: string;
  searches: number;
  avgResults: number;
  zeroResultSearches: number;
}

// ------------------------------------------------------------------ User administration (DIL /api/admin/v1)
export interface AdminUser {
  userId: number;
  email: string;
  displayName: string;
  role: UserRole;
  permissions: Permission[];
  customerId: number | null;
  employeeId: number | null;
  /** Store job title for employees (STORE_MANAGER, CASHIER, …). */
  employeeRole: string | null;
  storeName: string | null;
  isActive: boolean;
  createdAt: string;
  roleUpdatedAt: string;
}

export interface RoleChange {
  changeId: number;
  oldRole: UserRole;
  newRole: UserRole;
  changedBy: string;
  reason: string | null;
  changedAt: string;
}

export interface AdminUserDetail {
  user: AdminUser;
  roleHistory: RoleChange[];
}

export interface RoleInfo {
  role: UserRole;
  description: string;
  permissions: { key: Permission; description: string }[];
  userCount: number;
}
