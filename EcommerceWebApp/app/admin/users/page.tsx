import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { api } from "@/lib/api";
import { can, getSessionUser } from "@/lib/session";
import { AccessDenied } from "@/components/admin/AccessDenied";
import { Pagination } from "@/components/ui";
import { date } from "@/lib/format";
import { PROTECTED_ACCOUNTS, ROLE_LABELS, USER_ROLES } from "@/lib/roles";
import { ProfileSummary, RoleBadge } from "@/components/admin/UserBits";
import type { AdminUser, RoleInfo, UserRole } from "@/lib/types";

export const metadata: Metadata = { title: "Users & roles" };

// Who can sign in, what each role may do, and (with users.manage) changing roles. Reads the DIL's
// internal /api/admin/v1 routes from the server; the browser never reaches the DIL.

type Search = { role?: string; search?: string; page?: string };

export default async function UsersPage({ searchParams }: { searchParams: Promise<Search> }) {
  const viewer = await getSessionUser();
  if (!viewer) redirect("/account/login?next=/admin/users");
  if (!can(viewer, "users.view")) return <AccessDenied user={viewer} permission="users.view" what="User management" />;

  const params = await searchParams;
  const role = USER_ROLES.find((r) => r === params.role);
  const search = params.search?.trim().slice(0, 100) || undefined;
  const page = Math.max(1, Number(params.page) || 1);
  const [users, roles] = await Promise.all([api.adminUsers({ role, search, page, pageSize: 20 }), api.adminRoles()]);

  const href = (p: { role?: UserRole; search?: string; page?: number }) => {
    const q = new URLSearchParams();
    if (p.role) q.set("role", p.role);
    if (p.search) q.set("search", p.search);
    if (p.page && p.page > 1) q.set("page", String(p.page));
    const s = q.toString();
    return s ? `/admin/users?${s}` : "/admin/users";
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Users &amp; roles</h1>
        <p className="mt-1 text-sm text-stone-600">
          Everyone who can sign in, the role they hold and what it lets them do.{" "}
          {can(viewer, "users.manage") ? "Open a user to change their role." : "You can view users; changing roles needs users.manage."}
        </p>
      </div>

      <PermissionMatrix roles={roles} />

      <section className="rounded-2xl border border-stone-200 bg-white p-5">
        {/* Filters: one row above the table they scope. */}
        <div className="flex flex-wrap items-center gap-3">
          <nav aria-label="Filter by role" className="flex flex-wrap gap-1 text-sm">
            <FilterChip href={href({ search })} current={!role} label="All roles" />
            {roles.map((r) => (
              <FilterChip key={r.role} href={href({ role: r.role, search })} current={role === r.role} label={ROLE_LABELS[r.role]} />
            ))}
          </nav>
          <form action="/admin/users" className="ml-auto flex gap-2">
            {role && <input type="hidden" name="role" value={role} />}
            <input
              name="search"
              defaultValue={search}
              placeholder="Search name or email"
              aria-label="Search users by name or email"
              className="w-56 rounded-full border border-stone-300 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700"
            />
            <button className="rounded-full bg-emerald-900 px-4 py-1.5 text-sm font-semibold text-white hover:bg-emerald-800">Search</button>
            {search && (
              <Link href={href({ role })} className="self-center text-sm text-stone-500 hover:underline">
                Clear
              </Link>
            )}
          </form>
        </div>

        <p className="mt-4 text-xs text-stone-500">
          {users.totalCount.toLocaleString("en-US")} {users.totalCount === 1 ? "user" : "users"}
          {role ? ` with the ${ROLE_LABELS[role]} role` : ""}
          {search ? ` matching “${search}”` : ""} · admins first, then most recent role change
        </p>

        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[46rem] text-sm">
            <thead>
              <tr className="border-b border-stone-200 text-left text-xs text-stone-500">
                <th className="py-2 font-medium">User</th>
                <th className="py-2 font-medium">Role</th>
                <th className="py-2 font-medium">Profile</th>
                <th className="py-2 font-medium">Status</th>
                <th className="py-2 font-medium">Role since</th>
                <th className="py-2" aria-label="Open" />
              </tr>
            </thead>
            <tbody>
              {users.items.map((u) => (
                <UserRow key={u.userId} user={u} isViewer={u.userId === viewer.userId} />
              ))}
              {users.items.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-sm text-stone-500">
                    No users match. Try another search or role.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <Pagination page={users.page} totalPages={users.totalPages} hrefFor={(p) => href({ role, search, page: p })} />
      </section>
    </div>
  );
}

function FilterChip({ href, current, label }: { href: string; current: boolean; label: string }) {
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={`rounded-full border px-3 py-1 ${current ? "border-emerald-900 bg-emerald-900 font-semibold text-white" : "border-stone-200 text-stone-700 hover:border-emerald-700"}`}
    >
      {current && <span aria-hidden>✓ </span>}
      {label}
    </Link>
  );
}

function UserRow({ user, isViewer }: { user: AdminUser; isViewer: boolean }) {
  return (
    <tr className="border-b border-stone-100 last:border-0 hover:bg-stone-50">
      <td className="py-2.5">
        <Link href={`/admin/users/${user.userId}`} className="font-medium text-stone-900 hover:underline">
          {user.displayName}
        </Link>
        {isViewer && <span className="ml-2 text-xs text-stone-500">(you)</span>}
        {PROTECTED_ACCOUNTS.includes(user.email.toLowerCase()) && <span className="ml-2 text-xs text-stone-500">🔒 demo</span>}
        <span className="block text-xs text-stone-500">{user.email}</span>
      </td>
      <td className="py-2.5">
        <RoleBadge role={user.role} />
      </td>
      <td className="py-2.5 text-stone-700">
        <ProfileSummary user={user} />
      </td>
      <td className="py-2.5">{user.isActive ? <span className="text-stone-700">Active</span> : <span className="text-stone-500">⏸ Disabled</span>}</td>
      <td className="py-2.5 tabular-nums text-stone-700">{date(user.roleUpdatedAt)}</td>
      <td className="py-2.5 text-right">
        <Link href={`/admin/users/${user.userId}`} className="text-sm font-medium text-emerald-800 hover:underline" aria-label={`Open ${user.displayName}`}>
          Open →
        </Link>
      </td>
    </tr>
  );
}

/** Roles as columns, permissions as rows: who can do what, at a glance. */
function PermissionMatrix({ roles }: { roles: RoleInfo[] }) {
  const permissions = roles.at(-1)?.permissions ?? []; // the top role holds every permission
  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-5">
      <h2 className="text-sm font-medium text-stone-900">Roles and permissions</h2>
      <p className="text-xs text-stone-500">Each role includes everything the roles to its left can do.</p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[36rem] text-sm">
          <thead>
            <tr className="border-b border-stone-200 text-left">
              <th className="py-2 text-xs font-medium text-stone-500">Permission</th>
              {roles.map((r) => (
                <th key={r.role} className="py-2 text-center" title={r.description}>
                  <RoleBadge role={r.role} />
                  <span className="mt-1 block text-xs font-normal tabular-nums text-stone-500">{r.userCount.toLocaleString("en-US")} active</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {permissions.map((p) => (
              <tr key={p.key} className="border-b border-stone-100 last:border-0">
                <td className="py-2">
                  <code className="text-xs text-stone-900">{p.key}</code>
                  <span className="block text-xs text-stone-500">{p.description}</span>
                </td>
                {roles.map((r) => {
                  const has = r.permissions.some((rp) => rp.key === p.key);
                  return (
                    <td key={r.role} className="py-2 text-center" aria-label={`${ROLE_LABELS[r.role]}: ${has ? "yes" : "no"}`}>
                      {has ? <span className="font-semibold text-emerald-800">✓</span> : <span className="text-stone-300">—</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
