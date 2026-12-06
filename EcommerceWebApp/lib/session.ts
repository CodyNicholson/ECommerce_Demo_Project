import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { api, ApiError } from "./api";
import type { Permission, SessionUser } from "./types";

// Demo-grade session: the signed-in account's user id lives in an httpOnly cookie, and sign-in
// needs only an email (no password). A real storefront would use an identity provider and signed
// session tokens. The role and permissions are read from the DIL on every request, so a role
// change made in Swagger applies on the next page load.
export const SESSION_COOKIE = "hp_user";

/** The signed-in account, or null. Looked up once per request. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const value = (await cookies()).get(SESSION_COOKIE)?.value;
  const id = value ? Number(value) : NaN;
  if (!Number.isInteger(id) || id <= 0) return null;
  try {
    return await api.sessionUser(id);
  } catch (e) {
    // A deleted or disabled account is simply signed out; an unreachable DIL is a real error.
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
});

/** The shopper's customer id: null when signed out or for a staff account with no customer profile. */
export async function getCustomerId(): Promise<number | null> {
  return (await getSessionUser())?.customerId ?? null;
}

export const can = (user: SessionUser | null, permission: Permission) => !!user?.permissions.includes(permission);

/** For shopper pages: sends visitors to sign-in and staff-only accounts to the admin area. */
export async function requireCustomerId(next: string): Promise<number> {
  const user = await getSessionUser();
  if (!user) redirect(`/account/login?next=${encodeURIComponent(next)}`);
  if (!user.customerId) redirect("/admin");
  return user.customerId;
}
