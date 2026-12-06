import Link from "next/link";
import { signOut } from "@/app/actions";
import { ROLE_LABELS } from "@/lib/roles";
import type { Permission, SessionUser } from "@/lib/types";

/** Shown to a signed-in user who lacks the permission a staff page needs. */
export function AccessDenied({ user, permission, what }: { user: SessionUser; permission: Permission; what: string }) {
  const roles = permission === "analytics.view" ? "the Employee and Admin roles" : "the Admin role";
  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-stone-200 bg-white p-8 text-center">
      <p className="text-3xl" aria-hidden>
        🔒
      </p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">Staff only</h1>
      <p className="mt-2 text-sm text-stone-600">
        You&apos;re signed in as {user.displayName} ({ROLE_LABELS[user.role]}). {what} needs the <code>{permission}</code> permission, which
        comes with {roles}.
      </p>
      <p className="mt-2 text-sm text-stone-600">
        For the demo, sign in with {permission === "analytics.view" ? "one of the staff accounts" : "the demo admin account"} on the sign-in page.
      </p>
      <div className="mt-6 flex justify-center gap-3">
        <Link href="/" className="rounded-full border border-stone-300 px-4 py-2 text-sm font-medium hover:border-emerald-700">
          Back to the store
        </Link>
        <form action={signOut}>
          <button className="rounded-full bg-emerald-900 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800">Sign out</button>
        </form>
      </div>
    </div>
  );
}
