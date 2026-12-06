// The application's main flows as sequence diagrams for the How it works page. Each step is a message
// between two parts of the system; `event` steps are analytics being captured. Written to match the code:
// app/*, components/cart.tsx, EcomAnalyticsLib/src/*, EcommerceDIL controllers and OrderService.

export type ParticipantId = "shopper" | "staff" | "tracker" | "web" | "dil" | "db";

export const PARTICIPANTS: Record<ParticipantId, { label: string; sub: string }> = {
  shopper: { label: "Shopper", sub: "web browser" },
  staff: { label: "Staff member", sub: "web browser" },
  tracker: { label: "Analytics library", sub: "EcomAnalyticsLib" },
  web: { label: "Web app", sub: "Next.js server" },
  dil: { label: "DIL", sub: "Spring Boot API" },
  db: { label: "Database", sub: "PostgreSQL" },
};

export type StepKind = "call" | "reply" | "event" | "note";

export interface FlowStep {
  from: ParticipantId;
  /** Same as `from` for something a part does by itself; for notes, the last participant the note spans. */
  to: ParticipantId;
  kind: StepKind;
  label: string;
  /** Optional plain-English explanation shown in the step list under the diagram. */
  detail?: string;
}

export interface Flow {
  id: string;
  title: string;
  /** What happens, for a non-technical reader. */
  story: string;
  participants: ParticipantId[];
  steps: FlowStep[];
  /** The analytics events this flow records and what each one tells the business. */
  captures: { event: string; meaning: string }[];
}

export const FLOWS: Flow[] = [
  {
    id: "browse",
    title: "1. Browsing and searching",
    story:
      "A shopper types “lantern” into the search box. The web app asks the DIL for matching products, and the DIL looks them up in the database. While the results page shows, the analytics library quietly notes three things: a page was viewed, what was searched and how many results came back, and which products were actually seen on screen.",
    participants: ["shopper", "tracker", "web", "dil", "db"],
    steps: [
      { from: "shopper", to: "web", kind: "call", label: "Search “lantern”", detail: "The browser asks the web app for the page /products?search=lantern." },
      { from: "web", to: "dil", kind: "call", label: "GET /products?search=lantern", detail: "The web app's server asks the DIL. The browser never talks to the DIL or the database directly." },
      { from: "dil", to: "db", kind: "call", label: "Find matching products" },
      { from: "db", to: "dil", kind: "reply", label: "Products + total count" },
      { from: "dil", to: "web", kind: "reply", label: "One page of results" },
      { from: "web", to: "shopper", kind: "reply", label: "Results page" },
      { from: "shopper", to: "tracker", kind: "event", label: "page_view" },
      {
        from: "shopper",
        to: "tracker",
        kind: "event",
        label: "search: words, result count",
        detail: "Emails, phone numbers and long numbers are removed from the search words before they leave the browser. A count of 0 means the catalog is missing something people want.",
      },
      {
        from: "shopper",
        to: "tracker",
        kind: "event",
        label: "product_list_view: ids, positions",
        detail: "Recorded only when the list actually scrolls into view, so it counts products people saw, not just products on the page.",
      },
      { from: "tracker", to: "tracker", kind: "note", label: "Queued, sent in a batch (flow 6)" },
    ],
    captures: [
      { event: "page_view", meaning: "Which pages people visit and in what order." },
      { event: "search", meaning: "What people look for, and which searches find nothing (demand we are not meeting)." },
      { event: "product_list_view", meaning: "Which products were seen in a list and in what position (impressions)." },
    ],
  },
  {
    id: "product",
    title: "2. Looking at a product",
    story:
      "The shopper opens a product. The page shows its price, reviews and which stores have it. Analytics records the price and stock the shopper saw at that moment, which matters later: if the price changes tomorrow, we still know what this shopper was offered. Saving to a wishlist goes to the DIL and is recorded too.",
    participants: ["shopper", "tracker", "web", "dil", "db"],
    steps: [
      { from: "shopper", to: "web", kind: "call", label: "Open a product page" },
      { from: "web", to: "dil", kind: "call", label: "GET /products/{slug}" },
      { from: "dil", to: "db", kind: "call", label: "Product, ratings, stock per store" },
      { from: "db", to: "dil", kind: "reply", label: "Product details" },
      { from: "dil", to: "web", kind: "reply", label: "Product + related items" },
      { from: "web", to: "shopper", kind: "reply", label: "Product page" },
      {
        from: "shopper",
        to: "tracker",
        kind: "event",
        label: "product_view: price, stock shown",
        detail: "Includes the list price, sale price, whether it was in stock online and how many stores had it.",
      },
      { from: "shopper", to: "tracker", kind: "event", label: "product_list_view: related items" },
      { from: "shopper", to: "web", kind: "call", label: "♡ Save to wishlist", detail: "Only for signed-in customers." },
      { from: "web", to: "dil", kind: "call", label: "PUT /customers/{id}/wishlist/{product}" },
      { from: "dil", to: "db", kind: "call", label: "Save wishlist item" },
      { from: "shopper", to: "tracker", kind: "event", label: "wishlist_add" },
    ],
    captures: [
      { event: "product_view", meaning: "Interest in a product, and the exact price and stock the shopper saw." },
      { event: "wishlist_add / wishlist_remove", meaning: "Products people want but are not buying yet." },
    ],
  },
  {
    id: "cart",
    title: "3. Filling a cart",
    story:
      "The cart lives in the shopper's own browser until checkout, so adding and removing items doesn't touch the server at all. Each change is still recorded, with the cart's value after it. Whether a cart was abandoned isn't guessed in the browser: the database works it out later from carts with no order after 30 quiet minutes.",
    participants: ["shopper", "tracker", "web"],
    steps: [
      { from: "shopper", to: "shopper", kind: "call", label: "Add to cart", detail: "Saved in the browser's own storage, so the cart survives a page reload." },
      { from: "shopper", to: "tracker", kind: "event", label: "add_to_cart: price, qty, cart value" },
      { from: "shopper", to: "shopper", kind: "call", label: "Change quantity / remove" },
      { from: "shopper", to: "tracker", kind: "event", label: "cart_quantity_change / remove_from_cart" },
      { from: "shopper", to: "web", kind: "call", label: "Open the cart page" },
      { from: "web", to: "shopper", kind: "reply", label: "Cart page" },
      { from: "shopper", to: "tracker", kind: "event", label: "cart_view: items, cart value" },
      { from: "tracker", to: "web", kind: "note", label: "No order within 30 idle minutes = abandoned cart" },
    ],
    captures: [
      { event: "add_to_cart / remove_from_cart / cart_quantity_change", meaning: "What people consider buying, and second thoughts." },
      { event: "cart_view", meaning: "Carts people looked at, with their value." },
    ],
  },
  {
    id: "signin",
    title: "4. Signing in",
    story:
      "Signing in tells the store who the shopper is. The web app keeps the account number in a private cookie the page's own code cannot read, and asks the DIL for the account's role on every page, so a role change takes effect straight away. Analytics then links everything this browser did before signing in to the customer: browsing on Monday and buying on Tuesday become one story.",
    participants: ["shopper", "tracker", "web", "dil", "db"],
    steps: [
      { from: "shopper", to: "web", kind: "call", label: "Sign in with email", detail: "Demo store: no password. A real store would use a proper sign-in service." },
      { from: "web", to: "dil", kind: "call", label: "POST /users/login" },
      { from: "dil", to: "db", kind: "call", label: "Find the account" },
      { from: "db", to: "dil", kind: "reply", label: "User + role" },
      { from: "dil", to: "web", kind: "reply", label: "Role, permissions, customer id" },
      { from: "web", to: "shopper", kind: "reply", label: "Private cookie + redirect", detail: "Customers go to their account; staff go to the admin area." },
      { from: "shopper", to: "tracker", kind: "event", label: "identify: customer id only", detail: "Never the email, not even scrambled." },
      { from: "tracker", to: "web", kind: "event", label: "Batch → /api/analytics" },
      {
        from: "web",
        to: "dil",
        kind: "event",
        label: "identify (customer from cookie)",
        detail: "The web app trusts its own cookie, not what the browser claims, so nobody can pretend to be another customer.",
      },
      { from: "dil", to: "db", kind: "event", label: "Link browser → customer, backfill", detail: "Earlier anonymous visits from this browser are now credited to the customer." },
    ],
    captures: [
      { event: "identify", meaning: "Who the visitor is, so their earlier anonymous browsing can be joined to their purchases." },
      { event: "sign_out", meaning: "The visit ends; the next person on this computer starts as a new anonymous visitor." },
    ],
  },
  {
    id: "checkout",
    title: "5. Checking out and placing an order",
    story:
      "At checkout the shopper picks delivery or store pickup, a payment method and maybe a promo code. Placing the order sends everything to the DIL, which does the real work in one all-or-nothing step: prices the items, applies the promotion, shipping and tax, picks the warehouse or store, checks and reserves stock, saves the order and payment and adds loyalty points. Analytics records each checkout step and the final purchase, but never card numbers or addresses.",
    participants: ["shopper", "tracker", "web", "dil", "db"],
    steps: [
      { from: "shopper", to: "web", kind: "call", label: "Open checkout", detail: "Requires a signed-in customer." },
      { from: "web", to: "dil", kind: "call", label: "Customer profile + stores" },
      { from: "shopper", to: "tracker", kind: "event", label: "checkout_start: items, value" },
      { from: "shopper", to: "tracker", kind: "event", label: "fulfillment / payment method chosen" },
      { from: "shopper", to: "web", kind: "call", label: "Apply promo code" },
      { from: "web", to: "dil", kind: "call", label: "POST /promotions/validate" },
      { from: "shopper", to: "tracker", kind: "event", label: "promo_code_applied: valid?, discount" },
      { from: "shopper", to: "web", kind: "call", label: "Place order" },
      { from: "web", to: "dil", kind: "call", label: "POST /orders" },
      {
        from: "dil",
        to: "db",
        kind: "call",
        label: "Price, discount, shipping, tax, stock",
        detail: "Picks the nearest warehouse that can ship everything (or the pickup store) and locks the stock so two orders can't sell the same last item.",
      },
      { from: "dil", to: "db", kind: "call", label: "Save order, lines, payment, points", detail: "All of this is one transaction: if any part fails, nothing is saved." },
      { from: "dil", to: "web", kind: "reply", label: "Order, priced by the DIL" },
      { from: "web", to: "shopper", kind: "reply", label: "Order number + summary" },
      {
        from: "shopper",
        to: "tracker",
        kind: "event",
        label: "order_completed: lines, totals",
        detail: "Uses the prices the DIL charged, not what the browser displayed. Sent immediately instead of waiting for the next batch.",
      },
      { from: "tracker", to: "web", kind: "note", label: "If anything fails: checkout_error" },
    ],
    captures: [
      { event: "checkout_start", meaning: "How many carts reach checkout." },
      { event: "fulfillment_selected / payment_method_selected", meaning: "Delivery vs pickup, and which ways people like to pay." },
      { event: "promo_code_applied", meaning: "Which codes are tried, which work, and what they cost us." },
      { event: "checkout_error", meaning: "Where checkout breaks and loses sales." },
      { event: "order_completed", meaning: "The purchase: what was bought, at what price, with what discount." },
    ],
  },
  {
    id: "pipeline",
    title: "6. How an analytics event reaches the database",
    story:
      "Events are not sent one by one. The library collects them and sends a small bundle every few seconds, keeping unsent ones if the tab closes. The web app checks every bundle before passing it on: it throws away anything malformed, cleans text again, and fills in who the shopper is from its own cookie. The DIL then stores the events, ignoring any it has already seen.",
    participants: ["tracker", "web", "dil", "db"],
    steps: [
      { from: "tracker", to: "tracker", kind: "note", label: "Add ids, device, consent to each event", detail: "Every event gets a unique id, the browser's anonymous id, the visit id, device type and privacy choices." },
      {
        from: "tracker",
        to: "tracker",
        kind: "note",
        label: "No consent → nothing is sent",
        detail: "If the shopper turned analytics off, events are dropped. A browser's Global Privacy Control signal marks events “do not sell or share”.",
      },
      { from: "tracker", to: "tracker", kind: "note", label: "Wait for 20 events or 5 seconds" },
      { from: "tracker", to: "web", kind: "event", label: "POST /api/analytics (≤ 50 events)" },
      {
        from: "web",
        to: "web",
        kind: "note",
        label: "Check, clean, set customer from cookie",
        detail: "Rejects unknown event types and oversized bundles, strips unexpected fields, re-cleans text, and drops events from staff pages.",
      },
      { from: "web", to: "dil", kind: "event", label: "POST /analytics/v1/events" },
      { from: "dil", to: "db", kind: "call", label: "Save events (skip duplicates)" },
      { from: "dil", to: "db", kind: "call", label: "Update visit, searches, identity links" },
      { from: "dil", to: "web", kind: "reply", label: "Stored / duplicates" },
      { from: "web", to: "tracker", kind: "reply", label: "Accepted (or retry later)", detail: "If the server is busy, the library waits longer and longer between retries instead of losing events." },
    ],
    captures: [{ event: "session_start", meaning: "A new visit: where it started, the device, and the campaign that brought the visitor." }],
  },
  {
    id: "dashboard",
    title: "7. The staff analytics dashboard",
    story:
      "A staff member opens the dashboard. The web app first checks their role. It then asks the DIL for a summary of the chosen period, and the DIL adds up the events in the database. Only totals come back, never a customer's name or id, which is why the dashboard is safe to show in a public demo. Staff pages are not tracked themselves.",
    participants: ["staff", "web", "dil", "db"],
    steps: [
      { from: "staff", to: "web", kind: "call", label: "Open /admin/analytics" },
      { from: "web", to: "dil", kind: "call", label: "GET /users/{id}: role" },
      { from: "web", to: "web", kind: "note", label: "No analytics.view → “Staff only”" },
      { from: "web", to: "dil", kind: "call", label: "GET /reports/overview?days=30" },
      {
        from: "dil",
        to: "db",
        kind: "call",
        label: "Add up visits, funnel, searches, carts",
        detail: "A search term is shown only once two different visits searched for it, so one person's typing is never displayed.",
      },
      { from: "db", to: "dil", kind: "reply", label: "Totals only" },
      { from: "dil", to: "web", kind: "reply", label: "Overview" },
      { from: "web", to: "staff", kind: "reply", label: "Dashboard" },
    ],
    captures: [],
  },
  {
    id: "roles",
    title: "8. Changing someone's role",
    story:
      "An admin opens Users & roles, picks a person and changes their role, for example making a store manager an admin. The web app re-checks that the admin is allowed to, then the DIL makes the change and writes it into the role history with the admin's email and the reason. The person's next page load uses the new role.",
    participants: ["staff", "web", "dil", "db"],
    steps: [
      { from: "staff", to: "web", kind: "call", label: "Open Users & roles, pick a user" },
      { from: "web", to: "dil", kind: "call", label: "GET /admin/v1/users, /roles" },
      { from: "staff", to: "web", kind: "call", label: "Change role + reason" },
      {
        from: "web",
        to: "web",
        kind: "note",
        label: "Re-check users.manage; not own account",
        detail: "Also refuses the demo admin account, so a visitor to the public demo can't lock everyone out.",
      },
      { from: "web", to: "dil", kind: "call", label: "PUT /users/{id}/role (by: admin email)" },
      { from: "dil", to: "db", kind: "call", label: "Update role, write history", detail: "Refuses to demote the last remaining admin." },
      { from: "dil", to: "web", kind: "reply", label: "User + role history" },
      { from: "web", to: "staff", kind: "reply", label: "“Priya is now admin.”" },
    ],
    captures: [],
  },
];
