import { readJson, writeJson, type StorageLike } from "./storage";

export const ANONYMOUS_ID_KEY = "eal_aid";
export const SESSION_KEY = "eal_session";
export const CUSTOMER_ID_KEY = "eal_cid";
export const DEFAULT_SESSION_TIMEOUT_MS = 30 * 60 * 1000;
const COOKIE_MAX_AGE_S = 60 * 60 * 24 * 365;

export function uuid(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  const bytes = new Uint8Array(16);
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.split("; ").find((c) => c.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
}

function writeCookie(name: string, value: string | null): void {
  if (typeof document === "undefined") return;
  const secure = typeof location !== "undefined" && location.protocol === "https:" ? "; Secure" : "";
  document.cookie =
    value === null
      ? `${name}=; Max-Age=0; Path=/; SameSite=Lax${secure}`
      : `${name}=${encodeURIComponent(value)}; Max-Age=${COOKIE_MAX_AGE_S}; Path=/; SameSite=Lax${secure}`;
}

/**
 * First-party anonymous visitor id: kept in localStorage and mirrored to a cookie so the
 * server can read it too. Never derived from anything personal.
 */
export function getOrCreateAnonymousId(storage: StorageLike, useCookie = true): string {
  let id = storage.getItem(ANONYMOUS_ID_KEY);
  if (!isUuid(id) && useCookie) id = readCookie(ANONYMOUS_ID_KEY);
  if (!isUuid(id)) id = uuid();
  storage.setItem(ANONYMOUS_ID_KEY, id);
  if (useCookie) writeCookie(ANONYMOUS_ID_KEY, id);
  return id;
}

export function rotateAnonymousId(storage: StorageLike, useCookie = true): string {
  const id = uuid();
  storage.setItem(ANONYMOUS_ID_KEY, id);
  if (useCookie) writeCookie(ANONYMOUS_ID_KEY, id);
  return id;
}

export function clearAnonymousId(storage: StorageLike, useCookie = true): void {
  storage.removeItem(ANONYMOUS_ID_KEY);
  if (useCookie) writeCookie(ANONYMOUS_ID_KEY, null);
}

export interface SessionRecord {
  id: string;
  startedAt: number;
  lastActivityAt: number;
  landingPath: string | null;
  /** utm_source|utm_medium|utm_campaign of the visit that started the session, if any. */
  campaign: string | null;
}

/**
 * Returns the current session, starting a new one after `timeoutMs` of inactivity or when the
 * visitor arrives from a different campaign (the usual web-analytics session rules).
 */
export function touchSession(
  storage: StorageLike,
  now: number,
  path: string,
  campaign: string | null,
  timeoutMs = DEFAULT_SESSION_TIMEOUT_MS,
): { session: SessionRecord; isNew: boolean } {
  const current = readJson<SessionRecord>(storage, SESSION_KEY);
  const expired = !current || !isUuid(current.id) || now - current.lastActivityAt > timeoutMs;
  const newCampaign = !!campaign && !!current && campaign !== current.campaign;
  if (expired || newCampaign) {
    const session: SessionRecord = { id: uuid(), startedAt: now, lastActivityAt: now, landingPath: path, campaign };
    writeJson(storage, SESSION_KEY, session);
    return { session, isNew: true };
  }
  const session = { ...current, lastActivityAt: now };
  writeJson(storage, SESSION_KEY, session);
  return { session, isNew: false };
}

export function endSession(storage: StorageLike): void {
  storage.removeItem(SESSION_KEY);
}
