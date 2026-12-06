// Plain-English descriptions of every database table and how they group, for the How it works page.
// Column structure comes from ./schema.ts (generated from the database).

/** What each table holds, in words a non-technical reader can follow. */
export const TABLE_DESCRIPTIONS: Record<string, string> = {
  // Catalog
  categories: "The aisles of the store (Electronics, Outdoor & Camping…). A category can sit inside another one.",
  brands: "The companies that make our products.",
  suppliers: "Who we buy stock from, and how long they take to deliver.",
  products: "Everything we sell: name, description, price, sale price, cost, color and details. The heart of the catalog.",
  product_price_history: "Every price a product has had and when, so we can tell what something cost on any past day.",
  product_reviews: "Star ratings and reviews written by customers, marked when the reviewer really bought the item.",
  wishlist_items: "Products a customer saved for later.",
  // Stores and staff
  locations: "Our six stores and the warehouses (fulfillment centers) that ship online orders.",
  inventory: "How many of each product sit at each location, and how many are set aside for pickups.",
  employees: "Store staff, their job title and which store they work at.",
  registers: "The checkout tills in each store.",
  tax_rates: "The sales-tax rate for each US state.",
  // Customers and accounts
  customers: "Shopper profiles: name, contact details, loyalty number, tier, points and home store.",
  addresses: "Saved shipping addresses for each customer.",
  mobile_devices: "Phones that have our app installed, used for app orders and notifications.",
  users: "Sign-in accounts. Each has one role (Customer, Employee or Admin) and points to the customer or employee it belongs to.",
  user_role_changes: "A history of every role change: whose, from what to what, who made it and why.",
  // Orders
  promotions: "Promo codes, what discount they give, the minimum spend and which channel they work in.",
  orders: "Every purchase from the website, the app or a store till: who, where, how it is delivered and the totals.",
  order_items: "The lines of an order: which product, how many, at what price and with what discount.",
  order_status_history: "Each step an order went through (paid, shipped, delivered…) and when.",
  payments: "How an order was paid (card type and last 4 digits only, never the full number) and whether it went through.",
  shipments: "Parcels sent for an order, the carrier and the tracking number.",
  returns: "Items brought back or mailed back, why, how much was refunded and whether they went back on the shelf.",
  // Analytics
  web_session: "One visit to the store: when it started and ended, the device, where the visitor came from, and whether they ordered.",
  event: "One thing a shopper did: viewed a page, searched, added to cart, ordered… with the details of that moment.",
  search: "Every search typed into the store, cleaned of personal details, with how many results it found.",
  identity_link: "Links an anonymous visitor's browser to a customer once they sign in, so earlier browsing counts for them.",
};

export interface TableGroup {
  id: string;
  title: string;
  /** Plain-English explanation of the group. */
  summary: string;
  /** Diagram layout: each inner array is one column of tables, top to bottom. Keep linked tables in the same or
   * neighboring columns: a line that skips a column is drawn behind the boxes in between. */
  layout: string[][];
  /** How the tables connect, in sentences. */
  connections: string[];
}

export const TABLE_GROUPS: TableGroup[] = [
  {
    id: "catalog",
    title: "Products and the catalog",
    summary:
      "What we sell and how it is organized. Every product belongs to one category and one brand. Prices are kept over time, and customers can review products or save them to a wishlist.",
    layout: [["categories", "brands", "suppliers"], ["products"], ["product_price_history", "product_reviews", "wishlist_items"]],
    connections: [
      "A category can contain smaller categories (Outdoor → Tents).",
      "Each product has one category, one brand and usually one supplier.",
      "A product has many past prices, many reviews and can be on many wishlists.",
      "Reviews and wishlist items also point to the customer who wrote or saved them.",
    ],
  },
  {
    id: "stores",
    title: "Stores, stock and staff",
    summary:
      "Where things physically are. Locations are stores or warehouses; stock is counted per product per location. Staff work at a store, and each store has its tills.",
    layout: [["locations"], ["inventory", "employees", "registers"], ["tax_rates"]],
    connections: [
      "A location has many stock counts, employees and registers.",
      "A stock count is for one product at one location.",
      "Tax rates stand alone: an order looks up the rate for the state it ships to or is sold in.",
    ],
  },
  {
    id: "customers",
    title: "Customers and sign-in accounts",
    summary:
      "Who our shoppers are, and who can sign in. A customer profile holds shopping details; a user account holds the role that decides what someone may do on the site.",
    layout: [["customers"], ["addresses", "mobile_devices", "users"], ["user_role_changes"]],
    connections: [
      "A customer has saved addresses, app devices and a home store.",
      "A user account belongs to a customer, an employee, or neither (the demo admin).",
      "Every role change is written to the role history, which is never edited afterwards.",
    ],
  },
  {
    id: "orders",
    title: "Orders, payments and returns",
    summary:
      "Every sale, whichever way it happened. An order is the receipt; its lines say what was bought. Payments, status changes, parcels and returns all hang off the order.",
    layout: [["order_status_history", "payments", "shipments"], ["promotions", "orders"], ["order_items", "returns"]],
    connections: [
      "An order belongs to a customer (except anonymous in-store sales) and may use one promo code.",
      "In-store orders record the store, the register and the cashier; app orders record the phone.",
      "An order has many lines, status steps, payments and shipments.",
      "A return points to the exact order line that came back.",
    ],
  },
  {
    id: "analytics",
    title: "Shopping-behavior analytics",
    summary:
      "How people shop, not just what they buy. Kept in its own section of the database with no names, emails or addresses, only internal id numbers. Dashed lines are links by id that the database does not enforce, on purpose: one bad event must never block the rest.",
    layout: [["event"], ["web_session", "search"], ["identity_link"]],
    connections: [
      "A visit (session) has many events.",
      "Every search is also an event, with its own row holding the cleaned search words and result count.",
      "Events point to a customer and a product only by id number.",
      "The identity link connects a browser's anonymous id to a customer after they sign in.",
    ],
  },
];

/** A group's tables in reading order (the order of TABLE_DESCRIPTIONS), independent of the diagram layout. */
export const tablesOf = (group: TableGroup) => Object.keys(TABLE_DESCRIPTIONS).filter((t) => group.layout.some((col) => col.includes(t)));

/**
 * Links by id the database does not enforce (no foreign key), drawn dashed. `table.column` → target table.
 * The analytics tables deliberately have no foreign keys: see 03_analytics.sql.
 */
export const LOGICAL_LINKS: Record<string, string> = {
  "event.session_id": "web_session",
  "event.customer_id": "customers",
  "event.product_id": "products",
  "web_session.customer_id": "customers",
  "search.event_id": "event",
  "search.session_id": "web_session",
  "search.customer_id": "customers",
  "identity_link.customer_id": "customers",
};
