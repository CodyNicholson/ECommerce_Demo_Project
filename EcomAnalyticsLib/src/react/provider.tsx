import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { createTracker, noopTracker, type Tracker, type TrackerConfig } from "../tracker";

const AnalyticsContext = createContext<Tracker>(noopTracker);

export interface AnalyticsProviderProps {
  /** Read once, on the first client render. */
  config: Omit<TrackerConfig, "autoStart">;
  /**
   * The signed-in customer's internal id, or null when signed out. When it changes the provider
   * calls `identify()` or `reset()`. Leave undefined to manage identity yourself.
   */
  customerId?: number | null;
  children: ReactNode;
}

/**
 * Makes a tracker available to `useAnalytics()` and the `<Track…>` components.
 *
 * The tracker is created during the first client render (not in an effect) so that children's
 * mount effects, which React runs before their parent's, already have it. Creating it has no side
 * effects beyond reading storage; timers and listeners are attached in an effect.
 */
export function AnalyticsProvider({ config, customerId, children }: AnalyticsProviderProps) {
  const [tracker] = useState<Tracker>(() => (typeof window === "undefined" ? noopTracker : createTracker({ ...config, autoStart: false })));

  useEffect(() => {
    tracker.start();
    return () => tracker.stop();
  }, [tracker]);

  useEffect(() => {
    if (customerId === undefined) return;
    if (customerId === null) {
      if (tracker.getIds().customerId !== null) tracker.reset();
    } else {
      tracker.identify(customerId);
    }
  }, [tracker, customerId]);

  return <AnalyticsContext.Provider value={tracker}>{children}</AnalyticsContext.Provider>;
}

/** The current tracker; a no-op tracker during server rendering or outside an `<AnalyticsProvider>`. */
export function useAnalytics(): Tracker {
  return useContext(AnalyticsContext);
}
