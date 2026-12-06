import { parseBatch } from "ecom-analytics-lib/server";
import { api } from "@/lib/api";
import { getCustomerId } from "@/lib/session";

// Receives event batches from EcomAnalyticsLib in the browser. This is the trust boundary:
//  - parseBatch rejects oversized or malformed batches, drops unknown properties and re-scrubs free text;
//  - the customer comes from our httpOnly session cookie, never from what the browser claims;
//  - only WEB events are accepted on this route;
//  - staff pages (/admin) are not shopping behavior, so their events are dropped (identity
//    changes are kept: a shopper who signs in and lands on /admin is still linked).
// Analytics must never break shopping, so DIL failures are logged and answered with a retryable 503.

const IDENTITY_EVENTS = new Set(["identify", "sign_out"]);
const isAdminPath = (path: string) => path === "/admin" || path.startsWith("/admin/");

export async function POST(request: Request) {
  const result = parseBatch(await request.text(), { channels: ["WEB"] });
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });

  const customerId = await getCustomerId();
  const events = result.events
    .filter((e) => IDENTITY_EVENTS.has(e.type) || !isAdminPath(e.context.path))
    // An identify event must name the signed-in customer; anything else is a forged or stale claim.
    .filter((e) => e.type !== "identify" || (customerId !== null && (e.properties as { customerId: number }).customerId === customerId))
    .map((e) => ({ ...e, customerId }));

  if (events.length > 0) {
    try {
      await api.ingestAnalytics({ events });
    } catch (error) {
      console.error("analytics: forwarding to the DIL failed", error);
      return Response.json({ error: "Analytics temporarily unavailable" }, { status: 503 });
    }
  }
  return Response.json({ accepted: events.length, rejected: result.rejected.length + (result.events.length - events.length) }, { status: 202 });
}
