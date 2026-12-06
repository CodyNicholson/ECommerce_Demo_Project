import { StrictMode, type ReactNode } from "react";
import { act, render } from "@testing-library/react";
import { AnalyticsProvider, TrackProductList, TrackProductView, TrackSearch, useAnalytics, usePageView } from "../src/react";
import { memoryStorage } from "../src/storage";
import { memoryTransport, type MemoryTransport } from "../src/transports";
import { product } from "./helpers";

function renderWith(ui: ReactNode, transport: MemoryTransport, customerId?: number | null) {
  const config = { transport, storage: memoryStorage(), anonymousIdCookie: false };
  const wrap = (node: ReactNode, id?: number | null) => (
    <StrictMode>
      <AnalyticsProvider config={config} customerId={id}>
        {node}
      </AnalyticsProvider>
    </StrictMode>
  );
  const result = render(wrap(ui, customerId));
  return { ...result, rerenderWith: (node: ReactNode, id?: number | null) => result.rerender(wrap(node, id)) };
}

async function sent(transport: MemoryTransport, flush: () => Promise<void>) {
  await act(flush);
  return transport.events.map((e) => e.type);
}

let flush: () => Promise<void> = async () => {};
function Flusher() {
  const tracker = useAnalytics();
  flush = () => tracker.flush();
  return null;
}

describe("React bindings", () => {
  it("tracks a product view exactly once, even under Strict Mode and re-renders", async () => {
    const transport = memoryTransport();
    const { rerenderWith } = renderWith(
      <>
        <Flusher />
        <TrackProductView product={product} />
      </>,
      transport,
    );
    rerenderWith(
      <>
        <Flusher />
        <TrackProductView product={product} />
      </>,
    );
    expect(await sent(transport, flush)).toEqual(["session_start", "product_view"]);
  });

  it("tracks searches and page views when their inputs change", async () => {
    const transport = memoryTransport();
    function Page({ path, query }: { path: string; query: string }) {
      usePageView(path);
      return <TrackSearch query={query} resultCount={0} />;
    }
    const { rerenderWith } = renderWith(
      <>
        <Flusher />
        <Page path="/products" query="tent" />
      </>,
      transport,
    );
    rerenderWith(
      <>
        <Flusher />
        <Page path="/products/x" query="stove" />
      </>,
    );
    const types = await sent(transport, flush);
    expect(types.filter((t) => t === "page_view")).toHaveLength(2);
    expect(transport.events.filter((e) => e.type === "search").map((e) => (e.properties as { query: string }).query)).toEqual(["tent", "stove"]);
  });

  it("identifies and resets from the customerId prop", async () => {
    const transport = memoryTransport();
    const { rerenderWith } = renderWith(<Flusher />, transport, null);
    rerenderWith(<Flusher />, 42);
    rerenderWith(<Flusher />, null);
    expect(await sent(transport, flush)).toEqual(["session_start", "identify", "sign_out"]);
  });

  it("tracks list impressions with 1-based positions (falls back to mount without IntersectionObserver)", async () => {
    const transport = memoryTransport();
    renderWith(
      <div>
        <Flusher />
        <TrackProductList listId="category:tents" items={[{ productId: 3, price: 10 }, { productId: 9 }]} page={1} />
      </div>,
      transport,
    );
    await sent(transport, flush);
    const list = transport.events.find((e) => e.type === "product_list_view")!;
    expect(list.properties).toEqual({ listId: "category:tents", page: 1, items: [{ productId: 3, position: 1, price: 10 }, { productId: 9, position: 2 }] });
  });

  it("is a no-op outside a provider", () => {
    function Lonely() {
      return <>{String(useAnalytics().track("page_view", {}))}</>;
    }
    expect(render(<Lonely />).container.textContent).toBe("null");
  });
});
