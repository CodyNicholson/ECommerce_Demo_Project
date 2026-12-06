"use client";

import { useActionState, useRef } from "react";
import { signIn } from "@/app/actions";

type DemoGroup = { title: string; accounts: { email: string; note: string }[] };

export default function LoginForm({ next, demoGroups }: { next: string; demoGroups: DemoGroup[] }) {
  const [state, action, pending] = useActionState(signIn, undefined);
  const emailRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <>
      <form ref={formRef} action={action} className="mt-6 space-y-4 rounded-2xl border border-stone-200 bg-white p-6">
        <input type="hidden" name="next" value={next} />
        <label className="block text-sm">
          <span className="font-medium">Email address</span>
          <input ref={emailRef} name="email" type="email" required autoComplete="email" className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2" />
        </label>
        <p className="text-xs text-stone-500">Demo store: sign-in only checks that the email belongs to an account — there are no passwords.</p>
        {state?.error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{state.error}</p>}
        <button disabled={pending} className="w-full rounded-full bg-emerald-900 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60">
          {pending ? "Signing in…" : "Sign in"}
        </button>
      </form>
      {demoGroups.map((group) => (
        <div key={group.title} className="mt-6">
          <p className="text-sm font-medium">{group.title}</p>
          <ul className="mt-2 space-y-2">
            {group.accounts.map((a) => (
              <li key={a.email}>
                <button
                  type="button"
                  onClick={() => {
                    if (emailRef.current) emailRef.current.value = a.email;
                    formRef.current?.requestSubmit();
                  }}
                  className="w-full rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-left text-sm hover:border-emerald-700"
                >
                  <span className="font-medium">{a.email}</span>
                  <span className="block text-xs text-stone-500">{a.note}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}
