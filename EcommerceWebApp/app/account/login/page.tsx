import type { Metadata } from "next";
import LoginForm from "./LoginForm";

export const metadata: Metadata = { title: "Sign in" };

// Seeded demo customers (see EcommerceDIL/Database). Any customer email in the database works.
const DEMO_ACCOUNTS = [
  { email: "sophia.martin@example.com", note: "Platinum · shops web, app and in store" },
  { email: "alexander.thomas@example.com", note: "Platinum · 29 orders" },
  { email: "theodore.sato@example.com", note: "Gold member" },
  { email: "lucas.johnson@example.com", note: "Silver member" },
];

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <div className="mx-auto max-w-md">
      <h1 className="text-3xl font-semibold tracking-tight">Sign in</h1>
      <p className="mt-2 text-sm text-stone-600">See your order history from our website, app and stores, track deliveries and check out faster.</p>
      <LoginForm next={next ?? "/account"} demoAccounts={DEMO_ACCOUNTS} />
    </div>
  );
}
