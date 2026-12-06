import type { AnalyticsEvent, EventBatch } from "./schema";

/** Thrown by a transport. `retryable: false` means the batch was rejected as invalid and must be dropped, not retried. */
export class TransportError extends Error {
  constructor(
    message: string,
    public readonly retryable: boolean,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "TransportError";
  }
}

export interface Transport {
  /** Sends one batch. Resolves when the receiver accepted it; throws TransportError otherwise. */
  send(batch: EventBatch): Promise<void>;
  /** Best-effort send while the page is being hidden or unloaded. Returns true if the browser queued it. */
  sendBeacon?(batch: EventBatch): boolean;
}

export interface HttpTransportOptions {
  headers?: Record<string, string>;
  fetch?: typeof fetch;
}

/**
 * POSTs JSON batches to a first-party endpoint (fetch with `keepalive`, and `navigator.sendBeacon`
 * when the page is going away). 4xx answers other than 408/429 are treated as permanent rejections.
 */
export function httpTransport(endpoint: string, options: HttpTransportOptions = {}): Transport {
  return {
    async send(batch) {
      const doFetch = options.fetch ?? globalThis.fetch;
      let res: Response;
      try {
        res = await doFetch(endpoint, {
          method: "POST",
          keepalive: true,
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", ...options.headers },
          body: JSON.stringify(batch),
        });
      } catch (e) {
        throw new TransportError(e instanceof Error ? e.message : "Network error", true);
      }
      if (res.ok) return;
      const retryable = res.status >= 500 || res.status === 408 || res.status === 429;
      throw new TransportError(`Analytics endpoint answered ${res.status}`, retryable, res.status);
    },
    sendBeacon(batch) {
      if (typeof navigator === "undefined" || typeof navigator.sendBeacon !== "function") return false;
      try {
        return navigator.sendBeacon(endpoint, new Blob([JSON.stringify(batch)], { type: "application/json" }));
      } catch {
        return false;
      }
    },
  };
}

/** Logs each batch to the console. Useful while instrumenting a page. */
export function consoleTransport(label = "[analytics]"): Transport {
  return {
    async send(batch) {
      // eslint-disable-next-line no-console
      console.info(label, batch.events.length, "event(s)", batch.events);
    },
  };
}

export interface MemoryTransport extends Transport {
  readonly batches: EventBatch[];
  readonly events: AnalyticsEvent[];
  clear(): void;
}

/** Keeps batches in memory, for tests and demos. */
export function memoryTransport(): MemoryTransport {
  const batches: EventBatch[] = [];
  return {
    batches,
    get events() {
      return batches.flatMap((b) => b.events);
    },
    async send(batch) {
      batches.push(batch);
    },
    sendBeacon(batch) {
      batches.push(batch);
      return true;
    },
    clear() {
      batches.length = 0;
    },
  };
}
