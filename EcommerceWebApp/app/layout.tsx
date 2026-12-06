import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import { CartProvider } from "@/components/cart";
import { CartBadge } from "@/components/client";
import { Analytics } from "@/components/analytics";
import { can, getSessionUser } from "@/lib/session";
import { api } from "@/lib/api";
import "./globals.css";

// All pages show live catalog, inventory and account data from the DIL, so render on every request.
export const dynamic = "force-dynamic";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Harbor & Pine Co. — Gear for home & the outdoors", template: "%s | Harbor & Pine Co." },
  description: "Demo e-commerce storefront: electronics, home, outdoor, apparel, fitness and office goods.",
};

const navLink = "rounded-full px-3 py-2 text-sm font-medium hover:bg-emerald-800";

async function AccountLinks() {
  const user = await getSessionUser().catch(() => null);
  if (!user)
    return (
      <Link href="/account/login" className={navLink}>
        Sign in
      </Link>
    );
  const firstName = user.displayName.split(" ")[0];
  return (
    <>
      {can(user, "analytics.view") && (
        <Link href="/admin/analytics" className={`${navLink} text-amber-300`}>
          📊 Analytics
        </Link>
      )}
      {/* Staff accounts without a customer profile have no account pages: their name links to the admin area. */}
      <Link href={user.customerId ? "/account" : "/admin"} className={navLink}>
        👤 Hi, {firstName}
      </Link>
    </>
  );
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const [categories, user] = await Promise.all([api.categories().catch(() => []), getSessionUser().catch(() => null)]);
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <Analytics customerId={user?.customerId ?? null}>
          <CartProvider>
            <div className="bg-amber-100 py-1.5 text-center text-xs text-amber-950">
              Free shipping on orders over $75 · Free in-store pickup at 6 locations · Use code <b>HOLIDAY2026</b> for 20% off $100+
            </div>
            <header className="sticky top-0 z-20 bg-emerald-950 text-white shadow">
              <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3">
                <Link href="/" className="flex items-center gap-2 text-lg font-semibold tracking-tight whitespace-nowrap">
                  <span aria-hidden>🌲</span> Harbor &amp; Pine Co.
                </Link>
                <form action="/products" className="hidden flex-1 md:block">
                  <input
                    name="search"
                    placeholder="Search tents, headphones, cookware…"
                    className="w-full rounded-full bg-white/95 px-4 py-2 text-sm text-stone-900 placeholder:text-stone-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
                  />
                </form>
                <nav className="ml-auto flex items-center gap-1">
                  <Link href="/stores" className="hidden rounded-full px-3 py-2 text-sm font-medium hover:bg-emerald-800 sm:inline">
                    Stores
                  </Link>
                  <AccountLinks />
                  <CartBadge />
                </nav>
              </div>
              <div className="border-t border-emerald-900">
                <div className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 py-1.5 text-sm">
                  {categories.map((c) => (
                    <Link key={c.slug} href={`/products?category=${c.slug}`} className="whitespace-nowrap rounded-full px-3 py-1 text-emerald-100 hover:bg-emerald-800 hover:text-white">
                      {c.name}
                    </Link>
                  ))}
                  <Link href="/products?onSale=true" className="whitespace-nowrap rounded-full px-3 py-1 font-medium text-amber-300 hover:bg-emerald-800">
                    Deals
                  </Link>
                </div>
              </div>
            </header>
            <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8">{children}</main>
            <footer className="mt-12 border-t border-stone-200 bg-white">
              <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 text-sm text-stone-600 sm:grid-cols-4">
                <div>
                  <p className="font-semibold text-stone-900">🌲 Harbor &amp; Pine Co.</p>
                  <p className="mt-2">Gear for home and the outdoors — online, in our app and in six stores.</p>
                </div>
                <div>
                  <p className="font-semibold text-stone-900">Shop</p>
                  <ul className="mt-2 space-y-1">
                    {categories.slice(0, 4).map((c) => (
                      <li key={c.slug}>
                        <Link href={`/products?category=${c.slug}`} className="hover:underline">
                          {c.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="font-semibold text-stone-900">Help</p>
                  <ul className="mt-2 space-y-1">
                    <li>Free shipping over $75</li>
                    <li>60-day returns, in store or by mail</li>
                    <li>
                      <Link href="/stores" className="hover:underline">
                        Find a store
                      </Link>
                    </li>
                  </ul>
                </div>
                <div>
                  <p className="font-semibold text-stone-900">Get the app</p>
                  <p className="mt-2">Scan barcodes in store, track orders and get app-only deals like 15% off with APPONLY15.</p>
                </div>
              </div>
              <p className="pb-6 text-center text-xs text-stone-400">Demo project · fictional company, products and customers</p>
            </footer>
          </CartProvider>
        </Analytics>
      </body>
    </html>
  );
}
