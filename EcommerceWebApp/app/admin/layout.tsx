import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AdminTabs } from "@/components/admin/AdminTabs";
import { can, getSessionUser } from "@/lib/session";
import { signOut } from "@/app/actions";
import { ROLE_LABELS } from "@/lib/roles";

// Staff-only pages: keep them out of search engines (robots.txt also disallows /admin).
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: ReactNode }) {
  // Each page checks its own permission; the tabs only show what this user may open.
  const user = await getSessionUser().catch(() => null);
  const tabs = [
    ...(can(user, "analytics.view") ? [{ href: "/admin/analytics", label: "📊 Analytics" }] : []),
    ...(can(user, "users.view") ? [{ href: "/admin/users", label: "👥 Users & roles" }] : []),
    ...(can(user, "analytics.view") ? [{ href: "/admin/how-it-works", label: "📖 How it works" }] : []),
  ];
  return (
    <>
      {user && (
        <div className="mb-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b border-stone-200">
          <AdminTabs tabs={tabs} />
          {/* Staff accounts may have no /account page, so sign-out lives here on every admin page. */}
          <form action={signOut} className="ml-auto flex items-center gap-2 pb-2 text-xs text-stone-500">
            <span>
              {user.displayName} · {ROLE_LABELS[user.role]}
            </span>
            <button className="font-medium text-stone-700 underline hover:text-stone-900">Sign out</button>
          </form>
        </div>
      )}
      {children}
    </>
  );
}
