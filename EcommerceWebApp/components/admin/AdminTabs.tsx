"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Sections of the admin area the signed-in user may open; the current one is marked. */
export function AdminTabs({ tabs }: { tabs: { href: string; label: string }[] }) {
  const pathname = usePathname();
  if (tabs.length < 2) return null;
  return (
    <nav aria-label="Admin sections" className="-mb-px flex gap-1 text-sm">
      {tabs.map((t) => {
        const current = pathname === t.href || pathname.startsWith(`${t.href}/`);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={current ? "page" : undefined}
            className={`-mb-px border-b-2 px-3 py-2 font-medium ${current ? "border-emerald-800 text-emerald-900" : "border-transparent text-stone-600 hover:text-stone-900"}`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
