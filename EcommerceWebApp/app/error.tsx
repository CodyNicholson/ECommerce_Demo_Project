"use client";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-red-200 bg-red-50 p-8 text-center">
      <h1 className="text-xl font-semibold text-red-900">Something went wrong</h1>
      <p className="mt-2 text-sm text-red-800">{error.message || "The store is temporarily unavailable."}</p>
      <p className="mt-2 text-xs text-red-700">Make sure the EcommerceDIL API is running (default http://localhost:5080).</p>
      <button onClick={reset} className="mt-5 rounded-full bg-red-900 px-5 py-2 text-sm font-medium text-white">Try again</button>
    </div>
  );
}
