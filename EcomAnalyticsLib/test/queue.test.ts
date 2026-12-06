import { EventQueue, QUEUE_KEY } from "../src/queue";
import { memoryStorage } from "../src/storage";
import { TransportError, memoryTransport, type Transport } from "../src/transports";
import type { AnalyticsEvent } from "../src/schema";
import { uuid } from "../src/identity";

const event = (): AnalyticsEvent =>
  ({ eventId: uuid(), type: "page_view", properties: {} }) as unknown as AnalyticsEvent;

describe("EventQueue", () => {
  it("sends in requests of at most 50 events", async () => {
    const transport = memoryTransport();
    const q = new EventQueue({ transport, storage: memoryStorage() });
    for (let i = 0; i < 120; i++) q.enqueue(event());
    await q.flush();
    expect(transport.batches.map((b) => b.events.length)).toEqual([50, 50, 20]);
    expect(q.size).toBe(0);
  });

  it("flushes automatically at the batch size once started", async () => {
    const transport = memoryTransport();
    const q = new EventQueue({ transport, storage: memoryStorage(), batchSize: 3 });
    q.start();
    q.enqueue(event());
    q.enqueue(event());
    expect(transport.batches).toHaveLength(0);
    q.enqueue(event());
    await q.flush();
    expect(transport.events).toHaveLength(3);
    q.stop();
  });

  it("persists unsent events so a reload loses nothing", () => {
    const storage = memoryStorage();
    const q = new EventQueue({ transport: memoryTransport(), storage });
    q.enqueue(event());
    q.enqueue(event());
    expect(JSON.parse(storage.getItem(QUEUE_KEY)!)).toHaveLength(2);
    expect(new EventQueue({ transport: memoryTransport(), storage }).size).toBe(2);
  });

  it("keeps events and backs off after a retryable failure", async () => {
    let clock = 0;
    let fail = true;
    const sent: number[] = [];
    const transport: Transport = {
      async send(batch) {
        if (fail) throw new TransportError("503", true, 503);
        sent.push(batch.events.length);
      },
    };
    const q = new EventQueue({ transport, storage: memoryStorage(), now: () => clock });
    q.enqueue(event());
    await q.flush();
    expect(q.size).toBe(1);

    fail = false;
    await q.flush(); // still inside the 2 s backoff window
    expect(sent).toEqual([]);
    clock += 2001;
    await q.flush();
    expect(sent).toEqual([1]);
    expect(q.size).toBe(0);
  });

  it("drops a batch the server rejected as invalid instead of retrying forever", async () => {
    const errors: unknown[] = [];
    const transport: Transport = {
      async send() {
        throw new TransportError("400", false, 400);
      },
    };
    const q = new EventQueue({ transport, storage: memoryStorage(), onError: (e) => errors.push(e) });
    q.enqueue(event());
    await q.flush();
    expect(q.size).toBe(0);
    expect(errors).toHaveLength(1);
  });

  it("caps the queue, dropping the oldest events", () => {
    const q = new EventQueue({ transport: memoryTransport(), storage: memoryStorage(), maxQueueSize: 3 });
    const events = [event(), event(), event(), event()];
    events.forEach((e) => q.enqueue(e));
    expect(q.pending().map((e) => e.eventId)).toEqual(events.slice(1).map((e) => e.eventId));
  });

  it("uses sendBeacon when the page is hidden", () => {
    const transport = memoryTransport();
    const q = new EventQueue({ transport, storage: memoryStorage() });
    q.enqueue(event());
    q.flushWithBeacon();
    expect(transport.events).toHaveLength(1);
    expect(q.size).toBe(0);
  });
});
