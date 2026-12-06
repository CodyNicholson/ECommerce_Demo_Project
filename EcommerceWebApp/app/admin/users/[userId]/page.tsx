import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { api, ApiError } from "@/lib/api";
import { can, getSessionUser } from "@/lib/session";
import { AccessDenied } from "@/components/admin/AccessDenied";
import { RoleForm } from "@/components/admin/RoleForm";
import { ProfileSummary, RoleBadge } from "@/components/admin/UserBits";
import { date, dateTime } from "@/lib/format";
import { PROTECTED_ACCOUNTS, ROLE_LABELS } from "@/lib/roles";

type Props = { params: Promise<{ userId: string }> };

export const metadata: Metadata = { title: "User" };

export default async function UserPage({ params }: Props) {
  const { userId: raw } = await params;
  const viewer = await getSessionUser();
  if (!viewer) redirect(`/account/login?next=/admin/users/${encodeURIComponent(raw)}`);
  if (!can(viewer, "users.view")) return <AccessDenied user={viewer} permission="users.view" what="User management" />;

  const userId = Number(raw);
  if (!Number.isInteger(userId) || userId <= 0) notFound();
  const [detail, roles] = await Promise.all([
    api.adminUser(userId).catch((e) => {
      if (e instanceof ApiError && e.status === 404) notFound();
      throw e;
    }),
    api.adminRoles(),
  ]);
  const { user, roleHistory } = detail;
  const role = roles.find((r) => r.role === user.role);

  const lockedReason = !can(viewer, "users.manage")
    ? "Read only: changing roles needs the users.manage permission (Admin role)."
    : user.userId === viewer.userId
      ? "This is your own account. Another admin has to change your role."
      : PROTECTED_ACCOUNTS.includes(user.email.toLowerCase())
        ? "The demo admin account can't be changed here, so the public demo always has a way in."
        : undefined;

  return (
    <div className="space-y-6">
      <Link href="/admin/users" className="text-sm text-stone-500 hover:underline">
        ← All users
      </Link>

      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">{user.displayName}</h1>
        <RoleBadge role={user.role} />
        {!user.isActive && <span className="rounded-full bg-stone-200 px-2.5 py-0.5 text-xs font-semibold text-stone-700">⏸ Disabled</span>}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="space-y-4">
          <section className="rounded-2xl border border-stone-200 bg-white p-5">
            <h2 className="text-sm font-medium text-stone-900">Account</h2>
            <dl className="mt-3 grid grid-cols-[8rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
              <dt className="text-stone-500">Email</dt>
              <dd className="break-all">{user.email}</dd>
              <dt className="text-stone-500">Profile</dt>
              <dd>
                <ProfileSummary user={user} />
              </dd>
              <dt className="text-stone-500">Status</dt>
              <dd>{user.isActive ? "Active" : "Disabled (can't sign in)"}</dd>
              <dt className="text-stone-500">Account since</dt>
              <dd>{date(user.createdAt)}</dd>
              <dt className="text-stone-500">Role since</dt>
              <dd>{dateTime(user.roleUpdatedAt)}</dd>
            </dl>
          </section>

          <section className="rounded-2xl border border-stone-200 bg-white p-5">
            <h2 className="text-sm font-medium text-stone-900">What {ROLE_LABELS[user.role].toLowerCase()}s can do</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {role?.permissions.map((p) => (
                <li key={p.key}>
                  <span className="text-emerald-800">✓</span> <code className="text-xs">{p.key}</code>
                  <span className="block pl-4 text-xs text-stone-500">{p.description}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <section className="rounded-2xl border border-stone-200 bg-white p-5">
          <h2 className="text-sm font-medium text-stone-900">Change role</h2>
          <p className="mb-4 text-xs text-stone-500">Takes effect on the user&apos;s next page load. Recorded below with your email.</p>
          <RoleForm userId={user.userId} currentRole={user.role} roles={roles} lockedReason={lockedReason} />
        </section>
      </div>

      <section className="rounded-2xl border border-stone-200 bg-white p-5">
        <h2 className="text-sm font-medium text-stone-900">Role history</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[36rem] text-sm">
            <thead>
              <tr className="border-b border-stone-200 text-left text-xs text-stone-500">
                <th className="py-2 font-medium">When</th>
                <th className="py-2 font-medium">Change</th>
                <th className="py-2 font-medium">By</th>
                <th className="py-2 font-medium">Reason</th>
              </tr>
            </thead>
            <tbody>
              {roleHistory.map((c) => (
                <tr key={c.changeId} className="border-b border-stone-100 last:border-0">
                  <td className="py-2 tabular-nums">{dateTime(c.changedAt)}</td>
                  <td className="py-2">
                    {ROLE_LABELS[c.oldRole]} → <b className="font-semibold">{ROLE_LABELS[c.newRole]}</b>
                  </td>
                  <td className="py-2 text-stone-700">{c.changedBy}</td>
                  <td className="py-2 text-stone-700">{c.reason ?? <span className="text-stone-400">—</span>}</td>
                </tr>
              ))}
              {roleHistory.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-4 text-center text-xs text-stone-500">
                    No changes: {ROLE_LABELS[user.role].toLowerCase()} since the account was created.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
