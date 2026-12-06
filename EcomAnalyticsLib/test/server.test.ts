import { MAX_BATCH_BYTES, parseBatch, validateBatch } from "../src/server";
import { product, setup } from "./helpers";

function sampleEvents() {
  const { tracker, now } = setup();
  const view = tracker.track("product_view", product)!;
  const search = tracker.track("search", { query: "tent", resultCount: 3, filters: { category: "tents" } })!;
  return { events: [view, search], now: now() };
}

describe("validateBatch", () => {
  it("accepts events produced by the tracker", () => {
    const { events, now } = sampleEvents();
    const result = validateBatch({ events }, { now });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.rejected).toEqual([]);
    expect(result.events).toHaveLength(2);
    expect(result.events[0]!.properties).toEqual(events[0]!.properties);
  });

  it("strips unknown properties and re-scrubs free text", () => {
    const { events, now } = sampleEvents();
    const tampered = { ...events[1]!, properties: { query: "call 206-555-0142", resultCount: 0, injected: "x" } };
    const result = validateBatch({ events: [tampered] }, { now });
    expect(result.ok && result.events[0]!.properties).toEqual({ query: "call [phone]", resultCount: 0 });
  });

  it("rejects bad events individually and keeps the rest", () => {
    const { events, now } = sampleEvents();
    const bad = [
      { ...events[0]!, eventId: "nope" },
      { ...events[0]!, type: "made_up" },
      { ...events[0]!, properties: { ...product, price: -1 } },
      { ...events[0]!, occurredAt: "2020-01-01T00:00:00Z" },
      { ...events[0]!, consent: { analytics: false, saleOptOut: false } },
      events[1],
      events[1],
    ];
    const result = validateBatch({ events: bad }, { now });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.events).toHaveLength(1);
    expect(result.rejected.map((r) => r.index)).toEqual([0, 1, 2, 3, 4, 6]);
    expect(result.rejected[2]!.reason).toMatch(/properties\.price/);
    expect(result.rejected[5]!.reason).toMatch(/duplicate/);
  });

  it("restricts channels when asked", () => {
    const { events, now } = sampleEvents();
    const result = validateBatch({ events: [{ ...events[0]!, channel: "IN_STORE" }] }, { now, channels: ["WEB"] });
    expect(result.ok && result.rejected[0]!.reason).toMatch(/channel/);
  });

  it("fails whole batches that are malformed or too large", () => {
    expect(validateBatch(null)).toMatchObject({ ok: false, status: 400 });
    expect(validateBatch({ events: "x" })).toMatchObject({ ok: false, status: 400 });
    expect(validateBatch({ events: new Array(51).fill({}) })).toMatchObject({ ok: false, status: 413 });
    expect(parseBatch("{not json")).toMatchObject({ ok: false, status: 400 });
    expect(parseBatch(" ".repeat(MAX_BATCH_BYTES + 1))).toMatchObject({ ok: false, status: 413 });
  });
});
