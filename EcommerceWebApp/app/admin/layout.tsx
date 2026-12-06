import type { Metadata } from "next";
import type { ReactNode } from "react";

// Staff-only pages: keep them out of search engines (robots.txt also disallows /admin).
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AdminLayout({ children }: { children: ReactNode }) {
  return children;
}
