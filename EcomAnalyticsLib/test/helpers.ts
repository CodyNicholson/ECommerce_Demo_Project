import { memoryStorage } from "../src/storage";
import { memoryTransport } from "../src/transports";
import { createTracker, type TrackerConfig } from "../src/tracker";

export function setup(overrides: Partial<TrackerConfig> = {}) {
  let clock = Date.parse("2026-12-06T12:00:00Z");
  const storage = memoryStorage();
  const transport = memoryTransport();
  const tracker = createTracker({
    transport,
    storage,
    autoStart: false,
    anonymousIdCookie: false,
    now: () => clock,
    ...overrides,
  });
  return {
    tracker,
    storage,
    transport,
    advance: (ms: number) => {
      clock += ms;
    },
    now: () => clock,
  };
}

export const product = { productId: 7, productName: "Trail Tent 2P", category: "tents", price: 199.99, listPrice: 229.99, salePrice: 199.99, inStockOnline: true };
