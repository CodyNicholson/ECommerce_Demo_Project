import type { UserRole } from "./types";

// Roles in ascending order of access. The DIL (model/UserDtos.kt) defines what each one grants.
export const USER_ROLES: readonly UserRole[] = ["CUSTOMER", "EMPLOYEE", "ADMIN"];

export const ROLE_LABELS: Record<UserRole, string> = { CUSTOMER: "Customer", EMPLOYEE: "Employee", ADMIN: "Admin" };

export const ROLE_BADGES: Record<UserRole, string> = {
  CUSTOMER: "bg-stone-100 text-stone-700",
  EMPLOYEE: "bg-sky-100 text-sky-900",
  ADMIN: "bg-emerald-100 text-emerald-900",
};

/**
 * Accounts the storefront never changes. Sign-in is passwordless and the demo is public, so anyone can be
 * the demo admin: without this, a visitor could make someone else admin and then lock the demo admin out.
 * (Swagger on the internal DIL can still change it.)
 */
export const PROTECTED_ACCOUNTS: readonly string[] = ["admin@harborpine.example.com"];
