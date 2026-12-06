"use server";

import { revalidatePath } from "next/cache";
import { api, ApiError } from "@/lib/api";
import { can, getSessionUser } from "@/lib/session";
import { PROTECTED_ACCOUNTS, USER_ROLES } from "@/lib/roles";
import type { UserRole } from "@/lib/types";

export interface ChangeRoleState {
  ok?: boolean;
  message?: string;
}

/**
 * Changes a user's role. A server action is its own public entry point, so it re-checks everything
 * the page checked: signed in, `users.manage`, not the caller's own account, not a protected demo account.
 * The audit trail records the signed-in admin's email, never a name sent by the browser.
 */
export async function changeUserRole(_prev: ChangeRoleState | undefined, formData: FormData): Promise<ChangeRoleState> {
  const admin = await getSessionUser();
  if (!admin || !can(admin, "users.manage")) return { message: "You don't have permission to change roles." };

  const userId = Number(formData.get("userId"));
  const role = String(formData.get("role") ?? "") as UserRole;
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 300);
  if (!Number.isInteger(userId) || userId <= 0) return { message: "Unknown user." };
  if (!USER_ROLES.includes(role)) return { message: "Choose a role." };
  if (userId === admin.userId) return { message: "You can't change your own role. Ask another admin." };

  try {
    const { user } = await api.adminUser(userId);
    if (PROTECTED_ACCOUNTS.includes(user.email.toLowerCase()))
      return { message: "The demo admin account can't be changed here, so the demo always has a way in." };
    if (user.role === role) return { message: `${user.displayName} is already ${role.toLowerCase()}.` };

    await api.changeUserRole(userId, { role, changedBy: admin.email, reason: reason || undefined });
    revalidatePath("/admin/users");
    revalidatePath(`/admin/users/${userId}`);
    return { ok: true, message: `${user.displayName} is now ${role.toLowerCase()}.` };
  } catch (e) {
    return { message: e instanceof ApiError ? e.message : "The role change failed. Please try again." };
  }
}
