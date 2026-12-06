import Link from "next/link";
import { channelLabel, money, titleCase } from "@/lib/format";

export function Stars({ rating, count, size = "sm" }: { rating: number; count?: number; size?: "sm" | "lg" }) {
  const full = Math.round(rating);
  return (
    <span className={`inline-flex items-center gap-1 ${size === "lg" ? "text-lg" : "text-sm"}`}>
      <span className="text-amber-500" aria-label={`${rating.toFixed(1)} out of 5 stars`}>
        {"★".repeat(full)}
        <span className="text-stone-300">{"★".repeat(5 - full)}</span>
      </span>
      {count !== undefined && <span className="text-stone-500">({count})</span>}
    </span>
  );
}

export function Price({ price, listPrice, salePrice, size = "md" }: { price: number; listPrice: number; salePrice: number | null; size?: "md" | "lg" }) {
  const cls = size === "lg" ? "text-3xl" : "text-lg";
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      <span className={`${cls} font-semibold ${salePrice ? "text-red-700" : "text-stone-900"}`}>{money(price)}</span>
      {salePrice !== null && (
        <>
          <span className="text-sm text-stone-500 line-through">{money(listPrice)}</span>
          <span className="rounded bg-red-100 px-1.5 py-0.5 text-xs font-medium text-red-700">
            {Math.round((1 - salePrice / listPrice) * 100)}% off
          </span>
        </>
      )}
    </span>
  );
}

const statusColors: Record<string, string> = {
  PENDING: "bg-stone-100 text-stone-700",
  PAID: "bg-sky-100 text-sky-800",
  PROCESSING: "bg-indigo-100 text-indigo-800",
  SHIPPED: "bg-amber-100 text-amber-800",
  DELIVERED: "bg-emerald-100 text-emerald-800",
  COMPLETED: "bg-emerald-100 text-emerald-800",
  CANCELLED: "bg-stone-200 text-stone-600",
  REFUNDED: "bg-red-100 text-red-700",
  PARTIALLY_REFUNDED: "bg-orange-100 text-orange-800",
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${statusColors[status] ?? "bg-stone-100"}`}>
      {titleCase(status)}
    </span>
  );
}

const channelIcons: Record<string, string> = { WEB: "🖥️", MOBILE: "📱", IN_STORE: "🏬" };

export function ChannelBadge({ channel }: { channel: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-stone-200 px-2.5 py-0.5 text-xs text-stone-700">
      <span aria-hidden>{channelIcons[channel]}</span>
      {channelLabel[channel] ?? channel}
    </span>
  );
}

export function SectionHeading({ title, href, linkText = "View all" }: { title: string; href?: string; linkText?: string }) {
  return (
    <div className="mb-4 flex items-end justify-between">
      <h2 className="text-2xl font-semibold tracking-tight text-stone-900">{title}</h2>
      {href && (
        <Link href={href} className="text-sm font-medium text-emerald-800 hover:underline">
          {linkText} →
        </Link>
      )}
    </div>
  );
}

export function Pagination({ page, totalPages, hrefFor }: { page: number; totalPages: number; hrefFor: (page: number) => string }) {
  if (totalPages <= 1) return null;
  const pages = Array.from({ length: totalPages }, (_, i) => i + 1).filter(
    (p) => p === 1 || p === totalPages || Math.abs(p - page) <= 2,
  );
  return (
    <nav className="mt-8 flex flex-wrap items-center justify-center gap-1" aria-label="Pagination">
      {page > 1 && (
        <Link href={hrefFor(page - 1)} className="rounded-md px-3 py-1.5 text-sm hover:bg-stone-100">
          ← Prev
        </Link>
      )}
      {pages.map((p, i) => (
        <span key={p} className="flex items-center">
          {i > 0 && pages[i - 1] !== p - 1 && <span className="px-1 text-stone-400">…</span>}
          <Link
            href={hrefFor(p)}
            aria-current={p === page ? "page" : undefined}
            className={`rounded-md px-3 py-1.5 text-sm ${p === page ? "bg-emerald-900 text-white" : "hover:bg-stone-100"}`}
          >
            {p}
          </Link>
        </span>
      ))}
      {page < totalPages && (
        <Link href={hrefFor(page + 1)} className="rounded-md px-3 py-1.5 text-sm hover:bg-stone-100">
          Next →
        </Link>
      )}
    </nav>
  );
}


export { money };
