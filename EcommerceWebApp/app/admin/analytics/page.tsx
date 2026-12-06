import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { api } from "@/lib/api";
import { can, getSessionUser } from "@/lib/session";
import { signOut } from "@/app/actions";
import { TrendChart } from "@/components/admin/TrendChart";
import { dateTime, money, titleCase } from "@/lib/format";
import type { AnalyticsOverview, SessionUser } from "@/lib/types";

export const metadata: Metadata = { title: "Shopping analytics" };

// Staff dashboard over the behavioral events EcomAnalyticsLib collects. Everything shown is an
// aggregate from the DIL's /reports/overview: no names, emails, customer or session ids, so it can
// be demoed on the public site. Needs the analytics.view permission (Employee and Admin roles).

const RANGES = [7, 30, 90] as const;

// Reference categorical palette (validated: adjacent CVD ΔE 12.6, normal-vision ΔE 28.1 on white).
// Slots in fixed order; orange and aqua are under 3:1 on white, so every part also has a text label.
const SERIES = ["#257de0", "#f47230", "#00b894"];
const OTHER = "#a3a3a3";

const count = (n: number) => n.toLocaleString("en-US");
const compact = (n: number) => (n >= 10_000 ? new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n) : count(n));
const moneyCompact = (n: number) =>
  n >= 10_000 ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(n) : money(n);
const pct = (r: number | null, digits = 1) => (r === null ? "—" : `${(r * 100).toFixed(digits)}%`);
const share = (part: number, whole: number) => (whole > 0 ? part / whole : null);

export default async function AnalyticsDashboard({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const user = await getSessionUser();
  if (!user) redirect("/account/login?next=/admin/analytics");
  if (!can(user, "analytics.view")) return <AccessDenied user={user} />;

  const requested = Number((await searchParams).days);
  const days = (RANGES as readonly number[]).includes(requested) ? requested : 30;
  const data = await api.analyticsOverview(days).catch(() => null);

  return (
    <div className="space-y-6">
      <Header user={user} days={days} data={data} />
      {!data ? (
        <p className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
          The analytics service isn&apos;t answering right now. Check that the EcommerceDIL is running, then reload.
        </p>
      ) : data.totals.sessions === 0 ? (
        <p className="rounded-2xl border border-stone-200 bg-white p-6 text-sm text-stone-600">
          No shopping sessions in the last {days} days yet. Browse the store in another tab, or load the synthetic history
          (EcommerceDIL/Database/05_analytics_demo_data.sql), then reload.
        </p>
      ) : (
        <Dashboard data={data} />
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Header, range filter, role

function Header({ user, days, data }: { user: SessionUser; days: number; data: AnalyticsOverview | null }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-emerald-800">Staff · Harbor &amp; Pine</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">Shopping analytics</h1>
        <p className="mt-1 text-sm text-stone-600">
          Website behavior from EcomAnalyticsLib, last {days} days{data ? ` · updated ${dateTime(data.to)}` : ""}
        </p>
        {/* Filters scope everything below them: one row, date range first. */}
        <nav aria-label="Date range" className="mt-4 inline-flex rounded-full border border-stone-200 bg-white p-1 text-sm">
          {RANGES.map((r) => (
            <Link
              key={r}
              href={`/admin/analytics?days=${r}`}
              aria-current={r === days ? "page" : undefined}
              className={`rounded-full px-3 py-1 ${r === days ? "bg-emerald-900 font-semibold text-white" : "text-stone-700 hover:bg-stone-100"}`}
            >
              {r === days && <span aria-hidden>✓ </span>}Last {r} days
            </Link>
          ))}
        </nav>
      </div>
      <RoleCard user={user} />
    </div>
  );
}

function RoleCard({ user }: { user: SessionUser }) {
  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-4 text-sm">
      <div className="flex items-center gap-3">
        <div>
          <p className="font-medium text-stone-900">{user.displayName}</p>
          <p className="text-xs text-stone-500">{user.email}</p>
        </div>
        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-900">{titleCase(user.role)}</span>
      </div>
      <details className="mt-2 text-xs text-stone-600">
        <summary className="cursor-pointer select-none hover:text-stone-900">{user.permissions.length} permissions</summary>
        <ul className="mt-1 space-y-0.5 font-mono">
          {user.permissions.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
        <p className="mt-2 max-w-60">Roles are managed by admins in the DIL&apos;s Swagger UI (Users (admin) section).</p>
      </details>
      <form action={signOut} className="mt-3">
        <button className="text-xs font-medium text-stone-600 underline hover:text-stone-900">Sign out</button>
      </form>
    </div>
  );
}

function AccessDenied({ user }: { user: SessionUser }) {
  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-stone-200 bg-white p-8 text-center">
      <p className="text-3xl" aria-hidden>
        🔒
      </p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">Staff only</h1>
      <p className="mt-2 text-sm text-stone-600">
        You&apos;re signed in as {user.displayName} ({titleCase(user.role)}). The analytics dashboard needs the <code>analytics.view</code>{" "}
        permission, which comes with the Employee and Admin roles.
      </p>
      <p className="mt-2 text-sm text-stone-600">For the demo, sign in with one of the staff accounts on the sign-in page.</p>
      <div className="mt-6 flex justify-center gap-3">
        <Link href="/" className="rounded-full border border-stone-300 px-4 py-2 text-sm font-medium hover:border-emerald-700">
          Back to the store
        </Link>
        <form action={signOut}>
          <button className="rounded-full bg-emerald-900 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800">Sign out</button>
        </form>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Dashboard body

function Dashboard({ data }: { data: AnalyticsOverview }) {
  const t = data.totals;
  const carts = data.abandonedCarts;
  return (
    <>
      <section aria-label="Headline numbers" className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div className="flex flex-col justify-between rounded-2xl border border-stone-200 bg-white p-6">
          <p className="text-sm text-stone-600">Revenue from website orders</p>
          <p className="mt-2 text-5xl font-semibold tracking-tight text-stone-900">{moneyCompact(t.revenue)}</p>
          <p className="mt-3 text-sm text-stone-600">
            {count(t.orders)} orders · {t.averageOrderValue === null ? "—" : money(t.averageOrderValue)} average
          </p>
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <Stat label="Conversion rate" value={pct(t.conversionRate, 2)} note="sessions with an order" />
          <Stat label="Sessions" value={compact(t.sessions)} note={`${compact(t.visitors)} visitors`} />
          <Stat label="Signed in" value={pct(share(t.signedInSessions, t.sessions))} note="of sessions" />
          <Stat label="Cart abandonment" value={pct(carts.abandonmentRate)} note={`${moneyCompact(carts.abandonedValue)} left in carts`} />
          <Stat label="Product views" value={compact(t.productViews)} note={`${compact(t.pageViews)} page views`} />
          <Stat label="Searches with no results" value={pct(share(t.zeroResultSearches, t.searches))} note={`${count(t.zeroResultSearches)} of ${count(t.searches)} searches`} />
        </div>
      </section>

      <section aria-label="Daily trend" className="grid gap-4 lg:grid-cols-2">
        <TrendChart title="Sessions per day" unit="count" points={data.daily.map((d) => ({ day: d.day, value: d.sessions }))} />
        <TrendChart title="Revenue per day" unit="money" points={data.daily.map((d) => ({ day: d.day, value: d.revenue }))} />
      </section>

      <section className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card title="Shopping funnel" subtitle="Sessions reaching each step">
          <Funnel steps={data.funnel} />
        </Card>
        <Card title="Devices" subtitle="Share of sessions">
          <DeviceMix devices={data.devices} total={t.sessions} />
          <p className="mt-6 text-xs text-stone-500">
            {count(t.saleOptOutSessions)} sessions ({pct(share(t.saleOptOutSessions, t.sessions))}) opted out of data sale or sharing, including via
            Global Privacy Control.
          </p>
        </Card>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <Card title="Top searches" subtitle="What shoppers look for">
          <SearchTable rows={data.topSearches} showResults />
        </Card>
        <Card title="Searches with no results" subtitle="Demand the catalog isn't meeting">
          <SearchTable rows={data.zeroResultSearches} />
        </Card>
      </section>
      <p className="-mt-2 text-xs text-stone-500">
        Search terms appear once at least two different sessions searched for them, so one visitor&apos;s typing is never shown here.
      </p>

      <Card title="Top products" subtitle="By revenue, then product-page sessions">
        <ProductTable rows={data.topProducts} />
      </Card>

      <section className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Card title="Abandoned carts" subtitle="Added to cart, no order, idle for 30+ minutes">
          <dl className="grid grid-cols-2 gap-4">
            <MiniStat label="Abandoned carts" value={count(carts.abandoned)} />
            <MiniStat label="Value left behind" value={moneyCompact(carts.abandonedValue)} />
            <MiniStat label="Sessions with a cart" value={count(carts.cartSessions)} />
            <MiniStat label="Carts active now" value={count(carts.active)} />
          </dl>
        </Card>
        <Card title="Most recent abandoned carts" subtitle="No shopper details: device, size and value only">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-stone-200 text-left text-xs text-stone-500">
                <th className="py-2 font-medium">Last activity</th>
                <th className="py-2 font-medium">Device</th>
                <th className="py-2 text-right font-medium">Items</th>
                <th className="py-2 text-right font-medium">Cart value</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {carts.recent.map((c, i) => (
                <tr key={i} className="border-b border-stone-100 last:border-0">
                  <td className="py-2">{dateTime(c.lastSeenAt)}</td>
                  <td className="py-2 capitalize">{c.deviceType ?? "unknown"}</td>
                  <td className="py-2 text-right">{c.items ?? "—"}</td>
                  <td className="py-2 text-right">{c.cartValue === null ? "—" : money(c.cartValue)}</td>
                </tr>
              ))}
              {carts.recent.length === 0 && <EmptyRow cols={4} />}
            </tbody>
          </table>
        </Card>
      </section>

      <p className="text-xs text-stone-500">
        Aggregates only: no names, emails, addresses or customer ids are shown or sent to this page. Staff pages are not tracked.
      </p>
    </>
  );
}

// ------------------------------------------------------------------ Pieces

function Card({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-5">
      <h2 className="text-sm font-medium text-stone-900">{title}</h2>
      {subtitle && <p className="text-xs text-stone-500">{subtitle}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-4">
      <p className="text-sm text-stone-600">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-stone-900">{value}</p>
      {note && <p className="mt-1 text-xs text-stone-500">{note}</p>}
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-stone-500">{label}</dt>
      <dd className="mt-0.5 text-xl font-semibold text-stone-900">{value}</dd>
    </div>
  );
}

/** Horizontal bars from one baseline, 20px thick, 4px rounded data-end; value and rates at the tip. */
function Funnel({ steps }: { steps: AnalyticsOverview["funnel"] }) {
  const top = steps[0]?.sessions ?? 0;
  return (
    <ol className="space-y-3">
      {steps.map((s, i) => {
        const ofTop = share(s.sessions, top);
        const ofPrev = i > 0 ? share(s.sessions, steps[i - 1].sessions) : null;
        const label = `${s.label}: ${count(s.sessions)} sessions (${pct(ofTop)} of visits${ofPrev !== null ? `, ${pct(ofPrev)} of the step before` : ""})`;
        return (
          <li key={s.step} className="grid grid-cols-[8.5rem_minmax(0,1fr)] items-center gap-3 text-sm" title={label} aria-label={label}>
            <span className="text-stone-700">{s.label}</span>
            <div className="flex items-center gap-2">
              <div className="h-5 rounded-r bg-[#257de0] transition-opacity hover:opacity-80" style={{ width: `${Math.max((ofTop ?? 0) * 100, 0.5) * 0.7}%` }} />
              <span className="whitespace-nowrap tabular-nums text-stone-900">
                <b className="font-semibold">{count(s.sessions)}</b>
                <span className="ml-1.5 text-xs text-stone-500">{i <= 1 ? pct(ofTop ?? 1) : `${pct(ofTop)} · ${pct(ofPrev)} of prior`}</span>
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** One whole split into parts: a tall segmented bar, share printed inside, legend in block order. */
function DeviceMix({ devices, total }: { devices: AnalyticsOverview["devices"]; total: number }) {
  // Three slots at most; anything beyond folds into "Other" (a fourth hue would fail CVD separation).
  const parts = devices.slice(0, 3).map((d, i) => ({ name: d.deviceType, sessions: d.sessions, color: SERIES[i] }));
  const rest = devices.slice(3).reduce((n, d) => n + d.sessions, 0);
  if (rest > 0) parts.push({ name: "other", sessions: rest, color: OTHER });

  return (
    <div>
      <div className="flex h-7 gap-0.5" role="img" aria-label={parts.map((p) => `${p.name} ${pct(share(p.sessions, total))}`).join(", ")}>
        {parts.map((p) => {
          const s = share(p.sessions, total) ?? 0;
          if (s === 0) return null;
          return (
            <div
              key={p.name}
              className="flex items-center rounded px-2 text-xs font-semibold text-white transition-opacity hover:opacity-85"
              style={{ width: `${s * 100}%`, background: p.color }}
              title={`${p.name}: ${count(p.sessions)} sessions (${pct(s)})`}
            >
              {s >= 0.12 && pct(s, 0)}
            </div>
          );
        })}
      </div>
      <ul className="mt-4 space-y-1.5 text-sm">
        {parts.map((p) => (
          <li key={p.name} className="flex items-center gap-2">
            <span className="inline-block size-3 rounded-sm" style={{ background: p.color }} aria-hidden />
            <span className="capitalize text-stone-700">{p.name}</span>
            <span className="ml-auto tabular-nums text-stone-900">{count(p.sessions)} sessions</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SearchTable({ rows, showResults = false }: { rows: AnalyticsOverview["topSearches"]; showResults?: boolean }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-stone-200 text-left text-xs text-stone-500">
          <th className="py-2 font-medium">Search</th>
          <th className="py-2 text-right font-medium">Searches</th>
          <th className="py-2 text-right font-medium">{showResults ? "Avg. results" : "With no results"}</th>
        </tr>
      </thead>
      <tbody className="tabular-nums">
        {rows.map((r) => (
          <tr key={r.query} className="border-b border-stone-100 last:border-0">
            <td className="py-2">
              <Link href={`/products?search=${encodeURIComponent(r.query)}`} className="hover:underline">
                {r.query}
              </Link>
            </td>
            <td className="py-2 text-right">{count(r.searches)}</td>
            <td className="py-2 text-right">
              {showResults ? (
                r.avgResults === 0 ? (
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-900">⚠ none</span>
                ) : (
                  r.avgResults
                )
              ) : (
                count(r.zeroResultSearches)
              )}
            </td>
          </tr>
        ))}
        {rows.length === 0 && <EmptyRow cols={3} />}
      </tbody>
    </table>
  );
}

function ProductTable({ rows }: { rows: AnalyticsOverview["topProducts"] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[40rem] text-sm">
        <thead>
          <tr className="border-b border-stone-200 text-left text-xs text-stone-500">
            <th className="py-2 font-medium">Product</th>
            <th className="py-2 text-right font-medium">Viewed</th>
            <th className="py-2 text-right font-medium">Added to cart</th>
            <th className="py-2 text-right font-medium">View → cart</th>
            <th className="py-2 text-right font-medium">Ordered</th>
            <th className="py-2 text-right font-medium">Units</th>
            <th className="py-2 text-right font-medium">Revenue</th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {rows.map((p) => (
            <tr key={p.productId} className="border-b border-stone-100 last:border-0">
              <td className="py-2">
                <span className="text-stone-900">{p.productName}</span>
                <span className="ml-2 font-mono text-xs text-stone-400">{p.sku}</span>
              </td>
              <td className="py-2 text-right">{count(p.viewSessions)}</td>
              <td className="py-2 text-right">{count(p.addSessions)}</td>
              <td className="py-2 text-right">{pct(share(p.addSessions, p.viewSessions), 0)}</td>
              <td className="py-2 text-right">{count(p.purchaseSessions)}</td>
              <td className="py-2 text-right">{count(p.unitsPurchased)}</td>
              <td className="py-2 text-right font-medium text-stone-900">{money(p.revenue)}</td>
            </tr>
          ))}
          {rows.length === 0 && <EmptyRow cols={7} />}
        </tbody>
      </table>
    </div>
  );
}

function EmptyRow({ cols }: { cols: number }) {
  return (
    <tr>
      <td colSpan={cols} className="py-4 text-center text-xs text-stone-500">
        Nothing yet for this period.
      </td>
    </tr>
  );
}
