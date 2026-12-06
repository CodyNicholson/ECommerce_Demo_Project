import { isUuid } from "../src/identity";
import { SCHEMA_VERSION } from "../src/schema";
import { product, setup } from "./helpers";

afterEach(() => {
  Object.defineProperty(navigator, "globalPrivacyControl", { value: undefined, configurable: true });
  window.history.replaceState(null, "", "/");
});

describe("tracker", () => {
  it("builds a full envelope and starts a session on the first event", async () => {
    window.history.replaceState(null, "", "/products/trail-tent?utm_source=news&utm_medium=email&utm_campaign=winter");
    const { tracker, transport } = setup();
    const event = tracker.track("product_view", product);
    await tracker.flush();

    expect(transport.events.map((e) => e.type)).toEqual(["session_start", "product_view"]);
    expect(event).not.toBeNull();
    expect(isUuid(event!.eventId)).toBe(true);
    expect(isUuid(event!.anonymousId)).toBe(true);
    expect(event!.schemaVersion).toBe(SCHEMA_VERSION);
    expect(event!.channel).toBe("WEB");
    expect(event!.customerId).toBeNull();
    expect(event!.context.path).toBe("/products/trail-tent");
    expect(event!.context.landingPath).toBe("/products/trail-tent");
    expect(event!.context.utm).toEqual({ source: "news", medium: "email", campaign: "winter" });
    expect(event!.occurredAt).toBe("2026-12-06T12:00:00.000Z");
    expect(transport.events[0]!.properties).toEqual({ landingPath: "/products/trail-tent" });
  });

  it("never sends the query string in the path", () => {
    window.history.replaceState(null, "", "/products?search=jane@example.com");
    const { tracker } = setup();
    expect(tracker.page()!.context.path).toBe("/products");
  });

  it("keeps the session alive while active and rolls over after 30 minutes idle", () => {
    const { tracker, advance } = setup();
    const a = tracker.page()!;
    advance(29 * 60 * 1000);
    const b = tracker.page()!;
    advance(31 * 60 * 1000);
    const c = tracker.page()!;
    expect(b.sessionId).toBe(a.sessionId);
    expect(c.sessionId).not.toBe(b.sessionId);
  });

  it("starts a new session when the visitor arrives from a different campaign", () => {
    const { tracker } = setup();
    window.history.replaceState(null, "", "/?utm_source=a&utm_campaign=one");
    const a = tracker.page()!;
    window.history.replaceState(null, "", "/?utm_source=b&utm_campaign=two");
    const b = tracker.page()!;
    expect(b.sessionId).not.toBe(a.sessionId);
  });

  it("scrubs free text and drops PII-looking keys before queueing", () => {
    const { tracker } = setup();
    const e = tracker.track("search", { query: "receipt for bob@example.com", resultCount: 0, email: "bob@example.com" } as never)!;
    expect(e.properties).toEqual({ query: "receipt for [email]", resultCount: 0 });
  });

  it("identify links the customer to later events; reset rotates identity", () => {
    const { tracker } = setup();
    const before = tracker.page()!;
    tracker.identify(42);
    const after = tracker.page()!;
    expect(after.customerId).toBe(42);
    expect(after.anonymousId).toBe(before.anonymousId);

    tracker.reset();
    const out = tracker.page()!;
    expect(out.customerId).toBeNull();
    expect(out.anonymousId).not.toBe(before.anonymousId);
    expect(out.sessionId).not.toBe(before.sessionId);
  });

  it("records identify and sign_out events", async () => {
    const { tracker, transport } = setup();
    tracker.identify(42);
    tracker.identify(42); // same customer: no duplicate
    tracker.reset();
    await tracker.flush();
    expect(transport.events.map((e) => e.type)).toEqual(["session_start", "identify", "sign_out"]);
  });

  it("drops events and clears the queue when analytics consent is withdrawn", async () => {
    const { tracker, transport } = setup();
    tracker.page();
    tracker.setConsent({ analytics: false });
    expect(tracker.page()).toBeNull();
    await tracker.flush();
    expect(transport.events).toHaveLength(0);
  });

  it("respects a stored consent choice and the configured default", () => {
    expect(setup({ defaultConsent: { analytics: false } }).tracker.page()).toBeNull();
  });

  it("forces saleOptOut when the browser sends Global Privacy Control", () => {
    Object.defineProperty(navigator, "globalPrivacyControl", { value: true, configurable: true });
    const { tracker } = setup();
    tracker.setConsent({ saleOptOut: false });
    expect(tracker.page()!.consent).toEqual({ analytics: true, saleOptOut: true });
  });
});
