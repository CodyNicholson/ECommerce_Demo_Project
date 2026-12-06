import type { DeviceType, Utm } from "./schema";

const UTM_KEYS: [keyof Utm, string][] = [
  ["source", "utm_source"],
  ["medium", "utm_medium"],
  ["campaign", "utm_campaign"],
  ["term", "utm_term"],
  ["content", "utm_content"],
];

/** UTM parameters from a query string, or null when there are none. Values are capped at 100 chars. */
export function readUtm(search: string): Utm | null {
  const params = new URLSearchParams(search);
  const utm: Utm = {};
  for (const [key, param] of UTM_KEYS) {
    const value = params.get(param);
    if (value) utm[key] = value.slice(0, 100);
  }
  return Object.keys(utm).length ? utm : null;
}

export function campaignKey(utm: Utm | null): string | null {
  return utm ? [utm.source ?? "", utm.medium ?? "", utm.campaign ?? ""].join("|") : null;
}

/** Coarse device class from the user agent and viewport width. The user agent itself is never sent. */
export function detectDeviceType(userAgent: string | undefined, width: number | undefined): DeviceType {
  if (!userAgent && width === undefined) return "unknown";
  const ua = userAgent ?? "";
  if (/iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(ua)) return "tablet";
  if (/Mobi|iPhone|iPod|Android|BlackBerry|IEMobile|Opera Mini/i.test(ua)) return "mobile";
  if (width !== undefined && width > 0 && width < 768) return "mobile";
  return "desktop";
}

export function viewportClass(width: number | undefined): string | null {
  if (!width) return null;
  if (width < 640) return "sm";
  if (width < 1024) return "md";
  if (width < 1440) return "lg";
  return "xl";
}

/** Host of an external referrer; null when the referrer is this site or missing. */
export function referrerHost(referrer: string | undefined, currentHost: string | undefined): string | null {
  if (!referrer) return null;
  try {
    const host = new URL(referrer).host;
    return host && host !== currentHost ? host.slice(0, 100) : null;
  } catch {
    return null;
  }
}
