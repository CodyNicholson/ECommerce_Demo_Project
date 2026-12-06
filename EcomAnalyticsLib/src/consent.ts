import type { ConsentState } from "./schema";
import { readJson, writeJson, type StorageLike } from "./storage";

export const CONSENT_KEY = "eal_consent";

/** True when the browser sends the Global Privacy Control signal (a legal opt-out of sale/sharing in several US states). */
export function detectGpc(): boolean {
  return typeof navigator !== "undefined" && (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
}

/**
 * Starting consent: what the shopper chose before (stored), else the configured defaults.
 * A GPC signal always forces `saleOptOut`, whatever was stored or configured.
 */
export function loadConsent(storage: StorageLike, defaults: Partial<ConsentState> | undefined, gpc: boolean): ConsentState {
  const stored = readJson<Partial<ConsentState>>(storage, CONSENT_KEY);
  return {
    analytics: stored?.analytics ?? defaults?.analytics ?? true,
    saleOptOut: gpc || (stored?.saleOptOut ?? defaults?.saleOptOut ?? false),
  };
}

export function mergeConsent(current: ConsentState, change: Partial<ConsentState>, gpc: boolean): ConsentState {
  return {
    analytics: change.analytics ?? current.analytics,
    saleOptOut: gpc || (change.saleOptOut ?? current.saleOptOut),
  };
}

export function saveConsent(storage: StorageLike, consent: ConsentState): void {
  writeJson(storage, CONSENT_KEY, consent);
}
