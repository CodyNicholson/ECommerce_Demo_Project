import { useEffect, useRef } from "react";
import type { EventPropertiesMap, EventType, ListItem } from "../schema";
import { useAnalytics } from "./provider";

/**
 * Tracks `type` once per distinct `key` (defaults to the serialized properties). Re-renders with
 * the same key and React Strict Mode's double effects do not send duplicates.
 */
export function useTrackOnce<T extends EventType>(type: T, properties: EventPropertiesMap[T] | null, key?: string): void {
  const tracker = useAnalytics();
  const lastKey = useRef<string | null>(null);
  const dedupeKey = properties === null ? null : (key ?? `${type}:${JSON.stringify(properties)}`);
  const latest = useRef(properties);
  latest.current = properties;

  useEffect(() => {
    if (dedupeKey === null || lastKey.current === dedupeKey || latest.current === null) return;
    if (tracker.track(type, latest.current)) lastKey.current = dedupeKey;
  }, [tracker, type, dedupeKey]);
}

/** Tracks a `page_view` each time `path` changes. Pass the path from your router. */
export function usePageView(path: string, title?: string): void {
  useTrackOnce("page_view", title ? { title } : {}, `page_view:${path}`);
}

export interface TrackOnMountProps<T extends EventType> {
  type: T;
  properties: EventPropertiesMap[T];
  /** Fire again when this changes. Defaults to the serialized properties. */
  dedupeKey?: string;
}

/** Renders nothing; tracks one event when mounted. Usable from React Server Components. */
export function TrackOnMount<T extends EventType>({ type, properties, dedupeKey }: TrackOnMountProps<T>) {
  useTrackOnce(type, properties, dedupeKey);
  return null;
}

export function TrackProductView({ product }: { product: EventPropertiesMap["product_view"] }) {
  useTrackOnce("product_view", product, `product_view:${product.productId}`);
  return null;
}

export function TrackSearch(props: EventPropertiesMap["search"]) {
  useTrackOnce("search", props);
  return null;
}

export interface TrackProductListProps {
  listId: string;
  listName?: string;
  /** Product ids (and optionally prices) in display order; positions are assigned 1..n. */
  items: { productId: number; price?: number }[];
  page?: number;
  sort?: string;
}

/**
 * Tracks a `product_list_view` impression once the list scrolls into view (at least partly).
 * Renders an invisible marker: place it right before the list it describes.
 */
export function TrackProductList({ listId, listName, items, page, sort }: TrackProductListProps) {
  const tracker = useAnalytics();
  const marker = useRef<HTMLSpanElement>(null);
  const sentKey = useRef<string | null>(null);
  const key = `${listId}:${page ?? 1}:${sort ?? ""}:${items.map((i) => i.productId).join(",")}`;
  const latest = useRef({ listId, listName, items, page, sort });
  latest.current = { listId, listName, items, page, sort };

  useEffect(() => {
    if (sentKey.current === key || items.length === 0) return;
    const send = () => {
      if (sentKey.current === key) return;
      const p = latest.current;
      const listItems: ListItem[] = p.items.slice(0, 100).map((it, i) => ({ productId: it.productId, position: i + 1, ...(it.price !== undefined ? { price: it.price } : {}) }));
      const event = tracker.track("product_list_view", {
        listId: p.listId,
        items: listItems,
        ...(p.listName ? { listName: p.listName } : {}),
        ...(p.page !== undefined ? { page: p.page } : {}),
        ...(p.sort ? { sort: p.sort } : {}),
      });
      if (event) sentKey.current = key;
    };
    const el = marker.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      send();
      return;
    }
    // The marker has no size, so observe its parent: the list's container is what scrolls into view.
    const target = el.parentElement ?? el;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        send();
        observer.disconnect();
      }
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [tracker, key, items.length]);

  return <span ref={marker} hidden aria-hidden data-analytics-list={listId} />;
}
