// Server-side validation for event batches posted by the tracker. Use it at the first server that
// receives browser traffic: it rejects malformed input, drops unknown properties and re-scrubs
// free text, so the pipeline behind it only ever sees well-formed events.

import { isUuid } from "../identity";
import { CHANNELS, DEVICE_TYPES, EVENT_TYPES, SCHEMA_VERSION, type AnalyticsEvent, type EventType } from "../schema";
import { EVENT_SPECS, SpecError, bool, int, nullable, obj, oneOf, opt, str, type Field } from "./spec";

export const MAX_EVENTS_PER_BATCH = 50;
export const MAX_BATCH_BYTES = 64 * 1024;
/** Events older than this (client clock) are rejected; queued events normally flush within minutes. */
export const MAX_EVENT_AGE_MS = 7 * 24 * 60 * 60 * 1000;
/** Tolerance for client clocks running ahead. */
export const MAX_CLOCK_SKEW_MS = 24 * 60 * 60 * 1000;

export interface Rejection {
  index: number;
  eventId?: string;
  reason: string;
}

export type BatchResult =
  | { ok: true; events: AnalyticsEvent[]; rejected: Rejection[] }
  | { ok: false; status: 400 | 413; error: string };

export interface ValidateOptions {
  now?: number;
  /** Restrict the channels this endpoint accepts (e.g. only "WEB" for the storefront). */
  channels?: readonly string[];
}

const utmField = opt(
  nullable(
    obj({
      source: opt(str()),
      medium: opt(str()),
      campaign: opt(str()),
      term: opt(str()),
      content: opt(str()),
    }),
  ),
);

const contextField = obj({
  path: str(300),
  referrerHost: nullable(str(100)),
  landingPath: nullable(str(300)),
  utm: utmField,
  deviceType: oneOf(DEVICE_TYPES),
  viewport: nullable(str(4)),
});

const consentField = obj({ analytics: bool(), saleOptOut: bool() });
const customerIdField: Field = nullable(int(1));

function validateEvent(raw: unknown, now: number, channels: readonly string[]): AnalyticsEvent {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) throw new SpecError("event: expected an object");
  const e = raw as Record<string, unknown>;
  if (!isUuid(e.eventId)) throw new SpecError("eventId: expected a UUID");
  if (e.schemaVersion !== SCHEMA_VERSION) throw new SpecError(`schemaVersion: expected ${SCHEMA_VERSION}`);
  if (typeof e.type !== "string" || !(EVENT_TYPES as readonly string[]).includes(e.type)) throw new SpecError("type: unknown event type");
  if (!isUuid(e.anonymousId)) throw new SpecError("anonymousId: expected a UUID");
  if (!isUuid(e.sessionId)) throw new SpecError("sessionId: expected a UUID");
  if (typeof e.channel !== "string" || !channels.includes(e.channel)) throw new SpecError("channel: not accepted here");
  const at = typeof e.occurredAt === "string" ? Date.parse(e.occurredAt) : NaN;
  if (Number.isNaN(at)) throw new SpecError("occurredAt: expected an ISO timestamp");
  if (at > now + MAX_CLOCK_SKEW_MS || at < now - MAX_EVENT_AGE_MS) throw new SpecError("occurredAt: outside the accepted window");

  const type = e.type as EventType;
  const consent = consentField(e.consent, "consent") as AnalyticsEvent["consent"];
  if (!consent.analytics) throw new SpecError("consent: analytics consent was not given");

  return {
    eventId: (e.eventId as string).toLowerCase(),
    schemaVersion: SCHEMA_VERSION,
    type,
    occurredAt: new Date(at).toISOString(),
    anonymousId: (e.anonymousId as string).toLowerCase(),
    sessionId: (e.sessionId as string).toLowerCase(),
    customerId: customerIdField(e.customerId ?? null, "customerId") as number | null,
    channel: e.channel as AnalyticsEvent["channel"],
    context: contextField(e.context, "context") as AnalyticsEvent["context"],
    consent,
    properties: obj(EVENT_SPECS[type])(e.properties, "properties") as AnalyticsEvent["properties"],
  };
}

/**
 * Validates a parsed batch. Invalid *batches* fail as a whole (400); invalid *events* are listed in
 * `rejected` and the rest are returned, so one bad event never costs a shopper's whole session.
 */
export function validateBatch(input: unknown, options: ValidateOptions = {}): BatchResult {
  const now = options.now ?? Date.now();
  const channels = options.channels ?? CHANNELS;
  if (input === null || typeof input !== "object" || Array.isArray(input)) return { ok: false, status: 400, error: "Body must be a JSON object" };
  const events = (input as { events?: unknown }).events;
  if (!Array.isArray(events)) return { ok: false, status: 400, error: "`events` must be an array" };
  if (events.length > MAX_EVENTS_PER_BATCH) return { ok: false, status: 413, error: `At most ${MAX_EVENTS_PER_BATCH} events per batch` };

  const valid: AnalyticsEvent[] = [];
  const rejected: Rejection[] = [];
  const seen = new Set<string>();
  events.forEach((raw, index) => {
    try {
      const event = validateEvent(raw, now, channels);
      if (seen.has(event.eventId)) throw new SpecError("eventId: duplicate in batch");
      seen.add(event.eventId);
      valid.push(event);
    } catch (error) {
      const eventId = raw && typeof raw === "object" && isUuid((raw as { eventId?: unknown }).eventId) ? (raw as { eventId: string }).eventId : undefined;
      rejected.push({ index, eventId, reason: error instanceof Error ? error.message : "invalid event" });
    }
  });
  return { ok: true, events: valid, rejected };
}

/** Size-checks and parses a raw request body, then validates it. */
export function parseBatch(body: string, options: ValidateOptions = {}): BatchResult {
  if (new TextEncoder().encode(body).length > MAX_BATCH_BYTES) return { ok: false, status: 413, error: `Batch larger than ${MAX_BATCH_BYTES} bytes` };
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return { ok: false, status: 400, error: "Body is not valid JSON" };
  }
  return validateBatch(parsed, options);
}

export { EVENT_SPECS } from "./spec";
export { scrubText, normalizeQuery } from "../scrub";
export type { AnalyticsEvent, EventBatch, EventType } from "../schema";
