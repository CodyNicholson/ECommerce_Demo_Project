import { SCHEMA_VERSION, type AnalyticsEvent, type EventBatch } from "./schema";
import { readJson, writeJson, type StorageLike } from "./storage";
import { TransportError, type Transport } from "./transports";

export const QUEUE_KEY = "eal_queue";
/** Must not exceed the server's MAX_EVENTS_PER_BATCH. */
export const MAX_EVENTS_PER_REQUEST = 50;

export interface QueueOptions {
  transport: Transport;
  storage: StorageLike;
  /** Flush as soon as this many events are waiting. Default 20. */
  batchSize?: number;
  /** Flush at least this often while events are waiting. Default 5000 ms. */
  flushIntervalMs?: number;
  /** Oldest events are dropped beyond this many unsent events. Default 500. */
  maxQueueSize?: number;
  now?: () => number;
  onError?: (error: unknown) => void;
}

/**
 * Buffers events, persists unsent ones (so a reload or a network blip loses nothing), and sends
 * them in batches with exponential backoff on failure.
 */
export class EventQueue {
  private events: AnalyticsEvent[];
  private inFlight: Promise<void> | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private retryAt = 0;
  private retryDelayMs = 0;
  private readonly batchSize: number;
  private readonly flushIntervalMs: number;
  private readonly maxQueueSize: number;
  private readonly now: () => number;

  constructor(private readonly options: QueueOptions) {
    this.batchSize = Math.min(options.batchSize ?? 20, MAX_EVENTS_PER_REQUEST);
    this.flushIntervalMs = options.flushIntervalMs ?? 5000;
    this.maxQueueSize = options.maxQueueSize ?? 500;
    this.now = options.now ?? Date.now;
    this.events = readJson<AnalyticsEvent[]>(options.storage, QUEUE_KEY) ?? [];
    if (!Array.isArray(this.events)) this.events = [];
  }

  get size(): number {
    return this.events.length;
  }

  /** Copy of the unsent events (oldest first). */
  pending(): AnalyticsEvent[] {
    return [...this.events];
  }

  enqueue(event: AnalyticsEvent): void {
    this.events.push(event);
    if (this.events.length > this.maxQueueSize) this.events.splice(0, this.events.length - this.maxQueueSize);
    this.persist();
    if (this.timer && this.events.length >= this.batchSize) void this.flush();
  }

  /** Sends everything waiting, one request per 50 events. Concurrent calls share the same run. */
  flush(): Promise<void> {
    if (this.inFlight) return this.inFlight;
    if (this.events.length === 0 || this.now() < this.retryAt) return Promise.resolve();
    this.inFlight = this.drain().finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  /** Synchronous best-effort send for pagehide / visibilitychange. */
  flushWithBeacon(): void {
    const beacon = this.options.transport.sendBeacon?.bind(this.options.transport);
    if (!beacon || this.inFlight) return;
    while (this.events.length > 0) {
      const chunk = this.events.slice(0, MAX_EVENTS_PER_REQUEST);
      if (!beacon(this.batch(chunk))) break;
      this.events.splice(0, chunk.length);
    }
    this.persist();
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.flush(), this.flushIntervalMs);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  clear(): void {
    this.events = [];
    this.persist();
  }

  private async drain(): Promise<void> {
    while (this.events.length > 0) {
      const chunk = this.events.slice(0, MAX_EVENTS_PER_REQUEST);
      try {
        await this.options.transport.send(this.batch(chunk));
        this.retryDelayMs = 0;
        this.retryAt = 0;
      } catch (error) {
        this.options.onError?.(error);
        if (error instanceof TransportError && !error.retryable) {
          // The receiver rejected this batch as invalid: retrying would fail forever.
        } else {
          this.retryDelayMs = Math.min(this.retryDelayMs ? this.retryDelayMs * 2 : 2000, 60_000);
          this.retryAt = this.now() + this.retryDelayMs;
          return;
        }
      }
      // Remove what was sent (or permanently rejected). Match by id: new events may have arrived meanwhile.
      const sent = new Set(chunk.map((e) => e.eventId));
      this.events = this.events.filter((e) => !sent.has(e.eventId));
      this.persist();
    }
  }

  private batch(events: AnalyticsEvent[]): EventBatch {
    return { schemaVersion: SCHEMA_VERSION, sentAt: new Date(this.now()).toISOString(), events };
  }

  private persist(): void {
    writeJson(this.options.storage, QUEUE_KEY, this.events);
  }
}
