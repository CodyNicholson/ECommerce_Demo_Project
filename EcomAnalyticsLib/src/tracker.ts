import { detectGpc, loadConsent, mergeConsent, saveConsent } from "./consent";
import { campaignKey, detectDeviceType, readUtm, referrerHost, viewportClass } from "./context";
import {
  CUSTOMER_ID_KEY,
  DEFAULT_SESSION_TIMEOUT_MS,
  endSession,
  getOrCreateAnonymousId,
  rotateAnonymousId,
  touchSession,
  uuid,
} from "./identity";
import { EventQueue } from "./queue";
import {
  FREE_TEXT_FIELDS,
  SCHEMA_VERSION,
  type AnalyticsEvent,
  type Channel,
  type ConsentState,
  type EventContext,
  type EventPropertiesMap,
  type EventType,
} from "./schema";
import { scrubText, stripForbiddenKeys } from "./scrub";
import { browserStorage, type StorageLike } from "./storage";
import type { Transport } from "./transports";

export interface TrackerConfig {
  transport: Transport;
  channel?: Channel;
  storage?: StorageLike;
  /** Inactivity after which a new session starts. Default 30 minutes. */
  sessionTimeoutMs?: number;
  batchSize?: number;
  flushIntervalMs?: number;
  maxQueueSize?: number;
  /** Consent before the shopper has chosen. Defaults to analytics on, sale opt-out off (GPC still forces it on). */
  defaultConsent?: Partial<ConsentState>;
  /** Mirror the anonymous id to a first-party cookie. Default true. */
  anonymousIdCookie?: boolean;
  /** Start flush timers and page-hide listeners immediately. Default true; the React provider starts it in an effect instead. */
  autoStart?: boolean;
  /** Log every event to the console. */
  debug?: boolean;
  now?: () => number;
  onError?: (error: unknown) => void;
}

export interface TrackerIds {
  anonymousId: string;
  sessionId: string | null;
  customerId: number | null;
}

export interface Tracker {
  /** Records an event. Returns it, or null when consent is denied or tracking is unavailable. */
  track<T extends EventType>(type: T, properties: EventPropertiesMap[T]): AnalyticsEvent<T> | null;
  page(properties?: EventPropertiesMap["page_view"]): AnalyticsEvent<"page_view"> | null;
  /** Links this browser to a signed-in customer. A different customer than before starts a fresh identity first. */
  identify(customerId: number): void;
  /** Sign-out: records `sign_out`, forgets the customer and starts a new anonymous identity and session. */
  reset(): void;
  setConsent(change: Partial<ConsentState>): void;
  getConsent(): ConsentState;
  getIds(): TrackerIds;
  flush(): Promise<void>;
  start(): void;
  stop(): void;
}

function readCustomerId(storage: StorageLike): number | null {
  const n = Number(storage.getItem(CUSTOMER_ID_KEY));
  return Number.isInteger(n) && n > 0 ? n : null;
}

function scrubProperties<T extends EventType>(type: T, properties: EventPropertiesMap[T]): EventPropertiesMap[T] {
  const clean = stripForbiddenKeys(properties) as Record<string, unknown>;
  for (const field of FREE_TEXT_FIELDS[type] ?? []) {
    if (typeof clean[field] === "string") clean[field] = scrubText(clean[field] as string);
  }
  return clean as EventPropertiesMap[T];
}

/** A tracker that records nothing: used during server rendering and outside a provider. */
export const noopTracker: Tracker = {
  track: () => null,
  page: () => null,
  identify: () => {},
  reset: () => {},
  setConsent: () => {},
  getConsent: () => ({ analytics: false, saleOptOut: true }),
  getIds: () => ({ anonymousId: "", sessionId: null, customerId: null }),
  flush: () => Promise.resolve(),
  start: () => {},
  stop: () => {},
};

/**
 * Creates the browser tracker. Construction only reads storage; timers and listeners are attached
 * by `start()` (called automatically unless `autoStart: false`).
 */
export function createTracker(config: TrackerConfig): Tracker {
  if (typeof window === "undefined") return noopTracker;

  const storage = config.storage ?? browserStorage();
  const now = config.now ?? Date.now;
  const channel = config.channel ?? "WEB";
  const useCookie = config.anonymousIdCookie ?? true;
  const timeoutMs = config.sessionTimeoutMs ?? DEFAULT_SESSION_TIMEOUT_MS;
  const gpc = detectGpc();

  let consent = loadConsent(storage, config.defaultConsent, gpc);
  let anonymousId = getOrCreateAnonymousId(storage, useCookie);
  let customerId = readCustomerId(storage);
  let sessionId: string | null = null;
  let landingPath: string | null = null;
  let started = false;

  const queue = new EventQueue({
    transport: config.transport,
    storage,
    batchSize: config.batchSize,
    flushIntervalMs: config.flushIntervalMs,
    maxQueueSize: config.maxQueueSize,
    now,
    onError: config.onError,
  });

  const context = (): EventContext => {
    const width = typeof window.innerWidth === "number" ? window.innerWidth : undefined;
    return {
      path: window.location.pathname.slice(0, 300),
      referrerHost: referrerHost(document.referrer, window.location.host),
      landingPath,
      utm: readUtm(window.location.search),
      deviceType: detectDeviceType(navigator.userAgent, width),
      viewport: viewportClass(width),
    };
  };

  const build = <T extends EventType>(type: T, properties: EventPropertiesMap[T], ctx: EventContext): AnalyticsEvent<T> => ({
    eventId: uuid(),
    schemaVersion: SCHEMA_VERSION,
    type,
    occurredAt: new Date(now()).toISOString(),
    anonymousId,
    sessionId: sessionId!,
    customerId,
    channel,
    context: ctx,
    consent: { ...consent },
    properties: scrubProperties(type, properties),
  });

  const emit = (event: AnalyticsEvent) => {
    if (config.debug) console.info("[analytics]", event.type, event); // eslint-disable-line no-console
    queue.enqueue(event);
  };

  const track = <T extends EventType>(type: T, properties: EventPropertiesMap[T]): AnalyticsEvent<T> | null => {
    if (!consent.analytics) return null;
    try {
      const ctx = context();
      const { session, isNew } = touchSession(storage, now(), ctx.path, campaignKey(ctx.utm), timeoutMs);
      sessionId = session.id;
      landingPath = session.landingPath;
      ctx.landingPath = landingPath;
      if (isNew) emit(build("session_start", { landingPath: session.landingPath ?? ctx.path }, ctx));
      const event = build(type, properties, ctx);
      emit(event);
      return event;
    } catch (error) {
      config.onError?.(error);
      return null;
    }
  };

  const onPageHide = () => queue.flushWithBeacon();
  const onVisibility = () => {
    if (document.visibilityState === "hidden") queue.flushWithBeacon();
  };

  const tracker: Tracker = {
    track,
    page: (properties = {}) => track("page_view", properties),
    identify(id) {
      if (!Number.isInteger(id) || id <= 0 || id === customerId) return;
      if (customerId !== null) tracker.reset();
      customerId = id;
      storage.setItem(CUSTOMER_ID_KEY, String(id));
      track("identify", { customerId: id });
    },
    reset() {
      if (customerId !== null) track("sign_out", {});
      customerId = null;
      storage.removeItem(CUSTOMER_ID_KEY);
      anonymousId = rotateAnonymousId(storage, useCookie);
      endSession(storage);
      sessionId = null;
      landingPath = null;
    },
    setConsent(change) {
      consent = mergeConsent(consent, change, gpc);
      saveConsent(storage, consent);
      if (!consent.analytics) queue.clear();
    },
    getConsent: () => ({ ...consent }),
    getIds: () => ({ anonymousId, sessionId, customerId }),
    flush: () => queue.flush(),
    start() {
      if (started) return;
      started = true;
      queue.start();
      window.addEventListener("pagehide", onPageHide);
      document.addEventListener("visibilitychange", onVisibility);
      void queue.flush();
    },
    stop() {
      if (!started) return;
      started = false;
      queue.stop();
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisibility);
    },
  };

  if (config.autoStart ?? true) tracker.start();
  return tracker;
}
