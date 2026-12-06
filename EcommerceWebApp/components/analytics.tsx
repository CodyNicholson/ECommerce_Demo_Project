"use client";

import { Suspense, useState, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { AnalyticsProvider, httpTransport, useAnalytics, useTrackOnce, type TrackerConfig } from "ecom-analytics-lib/react";

// Shopping-behavior analytics (EcomAnalyticsLib). Events are batched in the browser and posted
// to our own /api/analytics route, which validates them, sets the customer from the session cookie
// and forwards them to the DIL. The browser never talks to the DIL directly.

const ENDPOINT = "/api/analytics";

function PageViews() {
  const pathname = usePathname();
  // The query string is part of the dedupe key (a new filter or page is a new view) but is never sent.
  const search = useSearchParams().toString();
  useTrackOnce("page_view", {}, `page_view:${pathname}?${search}`);
  return null;
}

export function Analytics({ customerId, children }: { customerId: number | null; children: ReactNode }) {
  const [config] = useState<Omit<TrackerConfig, "autoStart">>(() => ({
    transport: httpTransport(ENDPOINT),
    channel: "WEB",
    debug: process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_ANALYTICS_DEBUG === "1",
  }));
  return (
    <AnalyticsProvider config={config} customerId={customerId}>
      <Suspense fallback={null}>
        <PageViews />
      </Suspense>
      {children}
    </AnalyticsProvider>
  );
}

export { useAnalytics };
