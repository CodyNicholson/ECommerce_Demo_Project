"use client";

import { useActionState } from "react";
import { changeUserRole } from "@/app/admin/users/actions";
import { ROLE_LABELS } from "@/lib/roles";
import type { RoleInfo, UserRole } from "@/lib/types";

/**
 * Elevate or lower one user's role. `lockedReason` disables the form and says why (read-only viewer,
 * own account, protected demo account); the server action enforces the same rules on its own.
 */
export function RoleForm({ userId, currentRole, roles, lockedReason }: { userId: number; currentRole: UserRole; roles: RoleInfo[]; lockedReason?: string }) {
  const [state, action, pending] = useActionState(changeUserRole, undefined);
  const disabled = !!lockedReason || pending;

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="userId" value={userId} />
      {/* Keyed by the saved role so the selection resets to it after a successful change. */}
      <fieldset key={currentRole} disabled={disabled} className="space-y-2">
        <legend className="sr-only">Role</legend>
        {roles.map((r) => (
          <label
            key={r.role}
            className="flex cursor-pointer items-start gap-3 rounded-xl border border-stone-200 p-3 has-checked:border-emerald-800 has-checked:bg-emerald-50 has-disabled:cursor-not-allowed has-disabled:opacity-70"
          >
            <input type="radio" name="role" value={r.role} defaultChecked={r.role === currentRole} className="mt-1 accent-emerald-800" />
            <span className="text-sm">
              <span className="font-medium text-stone-900">{ROLE_LABELS[r.role]}</span>
              {r.role === currentRole && <span className="ml-2 text-xs text-stone-500">current</span>}
              <span className="block text-xs text-stone-600">{r.description}</span>
              <span className="mt-1 block font-mono text-[11px] text-stone-500">{r.permissions.map((p) => p.key).join(" · ")}</span>
            </span>
          </label>
        ))}
        <label className="block pt-1 text-sm">
          <span className="font-medium">Reason</span> <span className="text-xs text-stone-500">(optional, saved in the role history)</span>
          <input
            name="reason"
            maxLength={300}
            placeholder="e.g. Promoted to store manager"
            className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm disabled:bg-stone-50"
          />
        </label>
      </fieldset>

      {lockedReason ? (
        <p className="rounded-lg bg-stone-100 p-3 text-sm text-stone-700">🔒 {lockedReason}</p>
      ) : (
        <button disabled={disabled} className="rounded-full bg-emerald-900 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60">
          {pending ? "Saving…" : "Change role"}
        </button>
      )}
      {state?.message && (
        <p role="status" className={`rounded-lg p-3 text-sm ${state.ok ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-800"}`}>
          {state.ok ? "✓ " : "⚠ "}
          {state.message}
        </p>
      )}
    </form>
  );
}
