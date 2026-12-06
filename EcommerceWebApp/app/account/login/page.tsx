import type { Metadata } from "next";
import LoginForm from "./LoginForm";

export const metadata: Metadata = { title: "Sign in" };

// Seeded demo accounts (see EcommerceDIL/Database). Any customer or employee email in the database works.
const DEMO_CUSTOMERS = [
  { email: "sophia.martin@example.com", note: "Platinum · shops web, app and in store" },
  { email: "alexander.thomas@example.com", note: "Platinum · 29 orders" },
  { email: "theodore.sato@example.com", note: "Gold member" },
  { email: "lucas.johnson@example.com", note: "Silver member" },
];

// Staff accounts open the shopping-analytics dashboard (Employee and Admin roles).
const DEMO_STAFF = [
  { email: "admin@harborpine.example.com", note: "Admin · analytics dashboard, every permission" },
  { email: "alexander.robinson.1@harborpine.example.com", note: "Employee · store manager · analytics dashboard" },
];

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <div className="mx-auto max-w-md">
      <h1 className="text-3xl font-semibold tracking-tight">Sign in</h1>
      <p className="mt-2 text-sm text-stone-600">See your order history from our website, app and stores, track deliveries and check out faster.</p>
      <LoginForm next={next ?? ""} demoGroups={[{ title: "Try a demo customer", accounts: DEMO_CUSTOMERS }, { title: "Try a demo staff account", accounts: DEMO_STAFF }]} />
    </div>
  );
}
