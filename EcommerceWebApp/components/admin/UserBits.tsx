import { titleCase } from "@/lib/format";
import { ROLE_BADGES, ROLE_LABELS } from "@/lib/roles";
import type { AdminUser, UserRole } from "@/lib/types";

export function RoleBadge({ role }: { role: UserRole }) {
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${ROLE_BADGES[role]}`}>{ROLE_LABELS[role]}</span>;
}

export function ProfileSummary({ user }: { user: AdminUser }) {
  if (user.employeeId)
    return (
      <>
        {user.employeeRole ? titleCase(user.employeeRole) : "Employee"}
        {user.storeName && <span className="block text-xs text-stone-500">{user.storeName}</span>}
      </>
    );
  if (user.customerId) return <>Customer #{user.customerId}</>;
  return <span className="text-stone-500">Staff account</span>;
}
