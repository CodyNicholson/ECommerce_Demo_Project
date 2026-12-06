import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <p className="text-5xl" aria-hidden>🧭</p>
      <h1 className="mt-4 text-2xl font-semibold">We couldn&apos;t find that page</h1>
      <Link href="/products" className="mt-6 inline-block rounded-full bg-emerald-900 px-6 py-3 text-sm font-medium text-white">Browse products</Link>
    </div>
  );
}
