import "server-only";
import { cookies } from "next/headers";

// Demo-grade session: the signed-in customer's id lives in an httpOnly cookie.
// A real storefront would use a proper identity provider and signed session tokens.
export const SESSION_COOKIE = "hp_customer";

export async function getCustomerId(): Promise<number | null> {
  const value = (await cookies()).get(SESSION_COOKIE)?.value;
  const id = value ? Number(value) : NaN;
  return Number.isInteger(id) && id > 0 ? id : null;
}
