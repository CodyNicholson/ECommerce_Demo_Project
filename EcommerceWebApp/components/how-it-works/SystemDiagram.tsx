// The big-picture diagram: the browsers, the web app, the analytics library, the DIL and the database,
// and what travels between them. Hand-placed SVG so every label sits where it reads best.

const INK = "#1c1917";
const MUTED = "#78716c";
const LINE = "#44403c";
const GREEN = "#047857"; // analytics, same as the sequence diagrams

type Tone = "outer" | "inner" | "analytics" | "dashed";

const TONES: Record<Tone, { fill: string; stroke: string; dash?: string }> = {
  outer: { fill: "#fafaf9", stroke: "#d6d3d1" },
  inner: { fill: "#ffffff", stroke: "#e7e5e4" },
  analytics: { fill: "#ecfdf5", stroke: "#6ee7b7" },
  dashed: { fill: "#ffffff", stroke: "#a8a29e", dash: "5 4" },
};

function Box({ x, y, w, h, tone, title, lines = [], titleSize = 13 }: { x: number; y: number; w: number; h: number; tone: Tone; title: string; lines?: string[]; titleSize?: number }) {
  const t = TONES[tone];
  const top = tone === "outer" ? y + 22 : y + h / 2 - (lines.length * 15) / 2 + 4;
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={tone === "outer" ? 16 : 10} fill={t.fill} stroke={t.stroke} strokeDasharray={t.dash} />
      <text x={x + w / 2} y={top} textAnchor="middle" fontSize={titleSize} fontWeight={600} fill={tone === "analytics" ? "#065f46" : INK}>
        {title}
      </text>
      {lines.map((l, i) => (
        <text key={i} x={x + w / 2} y={top + 16 + i * 15} textAnchor="middle" fontSize={11.5} fill={tone === "analytics" ? "#047857" : MUTED}>
          {l}
        </text>
      ))}
    </g>
  );
}

function Arrow({ x1, x2, y, color = LINE, above, below, both = false, labelX }: { x1: number; x2: number; y: number; color?: string; above?: string; below?: string; both?: boolean; labelX?: number }) {
  const id = color === GREEN ? "sys-green" : "sys-ink";
  const mid = labelX ?? (x1 + x2) / 2;
  return (
    <g>
      <line x1={x1 + (both ? 6 : 0)} x2={x2 - 6} y1={y} y2={y} stroke={color} strokeWidth={1.75} markerEnd={`url(#${id})`} markerStart={both ? `url(#${id})` : undefined} />
      {above && (
        <text x={mid} y={y - 8} textAnchor="middle" fontSize={11.5} fontWeight={500} fill={color === GREEN ? GREEN : INK}>
          {above}
        </text>
      )}
      {below && (
        <text x={mid} y={y + 17} textAnchor="middle" fontSize={11} fill={MUTED}>
          {below}
        </text>
      )}
    </g>
  );
}

export function SystemDiagram() {
  return (
    <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white p-3">
      <svg
        viewBox="0 0 1220 600"
        width="100%"
        style={{ minWidth: 760, maxWidth: 1220 }}
        role="img"
        aria-label="System diagram. Shoppers' and staff browsers talk only to the web app, through a proxy. The analytics library inside the shopper's browser sends event bundles to the web app, which checks them and passes them to the DIL. The web app asks the DIL for everything else. Only the DIL talks to the PostgreSQL database, which has a shop section and an analytics section."
        className="mx-auto block"
      >
        <defs>
          {[
            ["sys-ink", LINE],
            ["sys-green", GREEN],
          ].map(([id, fill]) => (
            <marker key={id} id={id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" fill={fill} />
            </marker>
          ))}
        </defs>

        {/* Column headings */}
        {[
          [140, "In people's browsers"],
          [560, "Our website's server"],
          [875, "Data integration layer"],
          [1125, "Storage"],
        ].map(([x, label]) => (
          <text key={label} x={x} y={22} textAnchor="middle" fontSize={11} fontWeight={600} letterSpacing={0.6} fill={MUTED}>
            {String(label).toUpperCase()}
          </text>
        ))}

        {/* Browsers */}
        <Box x={20} y={40} w={240} h={260} tone="outer" title="🛍️ Shopper's browser" titleSize={14} />
        <Box x={36} y={88} w={208} h={64} tone="inner" title="Store pages" lines={["search, products, cart, checkout"]} />
        <Box x={36} y={192} w={208} h={92} tone="analytics" title="📊 Analytics library" lines={["EcomAnalyticsLib", "notes what shoppers do,", "sends it in small bundles"]} />

        <Box x={20} y={340} w={240} h={130} tone="outer" title="🧑‍💼 Staff browser" titleSize={14} />
        <Box x={36} y={384} w={208} h={64} tone="inner" title="Admin area" lines={["dashboard, users & roles"]} />

        {/* Web app */}
        <Box x={440} y={40} w={240} h={430} tone="outer" title="🌐 Web app" titleSize={14} lines={[]} />
        <text x={560} y={78} textAnchor="middle" fontSize={11.5} fill={MUTED}>
          Next.js · builds every page
        </text>
        <Box x={456} y={92} w={208} h={56} tone="inner" title="Pages & server actions" lines={["shows the store, places orders"]} />
        <Box x={456} y={210} w={208} h={56} tone="analytics" title="/api/analytics" lines={["checks & cleans each bundle"]} />
        <Box x={456} y={290} w={208} h={56} tone="inner" title="Sign-in & roles" lines={["private cookie, permission checks"]} />
        <Box x={456} y={388} w={208} h={56} tone="inner" title="Admin pages" lines={["only for staff roles"]} />

        {/* DIL */}
        <Box x={760} y={40} w={230} h={430} tone="outer" title="⚙️ DIL" titleSize={14} />
        <text x={875} y={78} textAnchor="middle" fontSize={11.5} fill={MUTED}>
          Spring Boot API · the only door to data
        </text>
        <Box x={776} y={92} w={198} h={56} tone="inner" title="Shopping APIs" lines={["products, customers, orders"]} />
        <Box x={776} y={210} w={198} h={56} tone="analytics" title="Analytics API" lines={["stores events, skips repeats"]} />
        <Box x={776} y={290} w={198} h={56} tone="inner" title="Users & roles API" lines={["sign-in, role changes, history"]} />
        <Box x={776} y={388} w={198} h={56} tone="inner" title="Reports" lines={["totals for the dashboard"]} />

        {/* Database cylinder */}
        <g>
          <path d="M1050,60 v390 a75,16 0 0 0 150,0 v-390" fill="#fafaf9" stroke="#d6d3d1" />
          <ellipse cx={1125} cy={60} rx={75} ry={16} fill="#f5f5f4" stroke="#d6d3d1" />
          <text x={1125} y={100} textAnchor="middle" fontSize={14} fontWeight={600} fill={INK}>
            🗄️ Database
          </text>
          <text x={1125} y={116} textAnchor="middle" fontSize={11.5} fill={MUTED}>
            PostgreSQL
          </text>
          <Box x={1062} y={134} w={126} h={156} tone="inner" title="shop" lines={["24 tables:", "products, stock,", "customers, users,", "orders, payments,", "returns…"]} />
          <Box x={1062} y={310} w={126} h={118} tone="analytics" title="analytics" lines={["4 tables:", "visits, events,", "searches,", "identity links"]} />
        </g>

        {/* Browser → web app. Everything public passes the proxy first. */}
        <Arrow x1={244} x2={456} y={120} above="pages & orders" labelX={399} />
        <g>
          <rect x={268} y={107} width={74} height={26} rx={13} fill="#ffffff" stroke="#a8a29e" />
          <text x={305} y={124} textAnchor="middle" fontSize={11} fontWeight={600} fill={INK}>
            🛡️ Proxy
          </text>
        </g>
        <Arrow x1={244} x2={456} y={238} color={GREEN} above="📊 event bundles" below="every few seconds" />
        <Arrow x1={244} x2={456} y={416} above="admin pages" below="same public site" />

        {/* Web app → DIL */}
        <Arrow x1={664} x2={776} y={120} above="requests" below="JSON" />
        <Arrow x1={664} x2={776} y={238} color={GREEN} above="📊 checked" below="events" />
        <Arrow x1={664} x2={776} y={318} above="who is this?" />
        <Arrow x1={664} x2={776} y={416} above="totals only" />

        {/* DIL → database */}
        <Arrow x1={990} x2={1062} y={200} above="SQL" />
        <Arrow x1={990} x2={1062} y={360} color={GREEN} above="SQL" />

        {/* Things around the edges */}
        <Box x={456} y={512} w={208} h={60} tone="dashed" title="Swagger UI" lines={["API docs for developers, internal"]} />
        <line x1={664} x2={826} y1={542} y2={542} stroke={MUTED} strokeDasharray="4 4" />
        <line x1={826} x2={826} y1={542} y2={476} stroke={MUTED} strokeDasharray="4 4" markerEnd="url(#sys-ink)" />
        <Box x={846} y={512} w={144} h={60} tone="dashed" title="Mobile app · tills" lines={["use the same DIL"]} />
        <line x1={918} x2={918} y1={512} y2={476} stroke={MUTED} strokeDasharray="4 4" markerEnd="url(#sys-ink)" />

        <text x={20} y={520} fontSize={11.5} fill={MUTED}>
          <tspan x={20}>The browser never talks to the DIL or</tspan>
          <tspan x={20} dy={15}>the database: only the web app does,</tspan>
          <tspan x={20} dy={15}>over a private network.</tspan>
        </text>
      </svg>
    </div>
  );
}
