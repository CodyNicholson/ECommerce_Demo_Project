import type { Metadata } from "next";
import { api } from "@/lib/api";

export const metadata: Metadata = { title: "Stores" };

export default async function StoresPage() {
  const stores = await api.stores();
  return (
    <div>
      <h1 className="text-3xl font-semibold tracking-tight">Our stores</h1>
      <p className="mt-1 text-stone-600">Shop in person, pick up online orders for free, and return anything bought online or in the app.</p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stores.map((s) => (
          <div key={s.locationId} className="rounded-2xl border border-stone-200 bg-white p-5">
            <p className="text-xs font-mono text-stone-400">{s.code}</p>
            <h2 className="mt-1 font-semibold">{s.name}</h2>
            <p className="mt-2 text-sm text-stone-600">{s.addressLine1}<br />{s.city}, {s.state} {s.postalCode}</p>
            <p className="mt-2 text-sm">{s.phone}</p>
            <p className="mt-2 text-xs text-stone-500">{s.openingHours}</p>
            {s.latitude && s.longitude && (
              <a
                href={`https://www.openstreetmap.org/?mlat=${s.latitude}&mlon=${s.longitude}#map=16/${s.latitude}/${s.longitude}`}
                target="_blank"
                rel="noreferrer"
                className="mt-3 inline-block text-sm font-medium text-emerald-800 hover:underline"
              >
                View on map →
              </a>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
