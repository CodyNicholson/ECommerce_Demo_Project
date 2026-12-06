const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export const money = (n: number) => currency.format(n);

// Date-only values ("2026-12-10") are calendar days, not instants: read them as local midnight so they never shift a day.
export const date = (iso: string) =>
  new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T00:00:00` : iso).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export const titleCase = (s: string) =>
  s
    .toLowerCase()
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");

export const channelLabel: Record<string, string> = {
  WEB: "Website",
  MOBILE: "Mobile app",
  IN_STORE: "In store",
};

export const fulfillmentLabel: Record<string, string> = {
  SHIP_TO_HOME: "Ship to home",
  BUY_ONLINE_PICKUP_IN_STORE: "Store pickup",
  IN_STORE_PURCHASE: "In-store purchase",
};
