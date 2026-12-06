import { TABLES, type ColumnInfo } from "@/lib/how-it-works/schema";
import { LOGICAL_LINKS, type TableGroup } from "@/lib/how-it-works/tables";

// Entity-relationship diagram for one group of tables, as SVG. Each box is a table with its columns;
// a line runs from a column that points at another table (a foreign key) to that table's header.
// Solid lines are enforced by the database, dashed ones are links by id only (the analytics tables).

const BOX_W = 250;
const HEAD_H = 30;
const ROW_H = 19;
const COL_GAP = 120;
const V_GAP = 26;
const MAX_ROWS = 13;

interface Row {
  col?: ColumnInfo & { target?: string; logical?: boolean };
  more?: number;
}

function rowsFor(table: string): Row[] {
  const cols = TABLES[table].columns.map((c) => {
    const logical = LOGICAL_LINKS[`${table}.${c.name}`];
    return { ...c, target: c.fk ?? logical, logical: !c.fk && !!logical };
  });
  if (cols.length <= MAX_ROWS) return cols.map((col) => ({ col }));
  // Long tables: keep every key column, then fill with the others in order.
  const keep = new Set(cols.filter((c) => c.pk || c.target).map((c) => c.name));
  for (const c of cols) if (keep.size < MAX_ROWS - 1) keep.add(c.name);
  const shown = cols.filter((c) => keep.has(c.name)).map((col) => ({ col }) as Row);
  return [...shown, { more: cols.length - shown.length }];
}

export function ErDiagram({ group }: { group: TableGroup }) {
  const boxes = new Map<string, { x: number; y: number; rows: Row[]; h: number }>();
  const colHeights = group.layout.map((col) => col.reduce((sum, t) => sum + HEAD_H + rowsFor(t).length * ROW_H, 0) + V_GAP * (col.length - 1));
  const height = Math.max(...colHeights) + 20;
  group.layout.forEach((col, ci) => {
    let y = 10 + (height - 20 - colHeights[ci]) / 2; // center each column
    for (const t of col) {
      const rows = rowsFor(t);
      const h = HEAD_H + rows.length * ROW_H;
      boxes.set(t, { x: 10 + ci * (BOX_W + COL_GAP), y, rows, h });
      y += h + V_GAP;
    }
  });
  // Extra room on the right for a same-column loop in the last column (returns → order_items).
  const width = 20 + group.layout.length * BOX_W + (group.layout.length - 1) * COL_GAP + 50;

  // Lines from each linking column to the header of the table it points at (when that table is drawn here).
  const links: { d: string; logical: boolean; key: string }[] = [];
  for (const [t, b] of boxes) {
    b.rows.forEach((r, i) => {
      const target = r.col?.target;
      if (!target || !boxes.has(target)) return;
      const tb = boxes.get(target)!;
      const sy = b.y + HEAD_H + i * ROW_H + ROW_H / 2;
      const ty = tb.y + HEAD_H / 2;
      let d: string;
      if (target === t) {
        // Points at its own table (a category inside a category): a loop on the right.
        const x = b.x + BOX_W;
        d = `M${x},${sy} C${x + 45},${sy} ${x + 45},${ty} ${x + 6},${ty}`;
      } else if (tb.x === b.x) {
        const x = b.x + BOX_W;
        d = `M${x},${sy} C${x + 55},${sy} ${x + 55},${ty} ${x + 6},${ty}`;
      } else {
        const right = tb.x > b.x;
        const sx = right ? b.x + BOX_W : b.x;
        const tx = right ? tb.x - 6 : tb.x + BOX_W + 6;
        const mid = (sx + tx) / 2;
        d = `M${sx},${sy} C${mid},${sy} ${mid},${ty} ${tx},${ty}`;
      }
      links.push({ d, logical: !!r.col?.logical, key: `${t}.${r.col!.name}` });
    });
  }

  return (
    <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white p-3">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        style={{ minWidth: Math.min(width, 700), maxWidth: width }}
        role="img"
        aria-label={`Database diagram: ${group.title}. Tables: ${[...boxes.keys()].join(", ")}.`}
        className="mx-auto block"
      >
        <defs>
          <marker id={`er-${group.id}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M0,0 L10,5 L0,10 z" fill="#78716c" />
          </marker>
        </defs>
        {links.map((l) => (
          <g key={l.key}>
            <path d={l.d} fill="none" stroke="#a8a29e" strokeWidth={1.5} strokeDasharray={l.logical ? "5 4" : undefined} markerEnd={`url(#er-${group.id})`} />
          </g>
        ))}
        {[...boxes].map(([t, b]) => (
          <TableBox key={t} name={t} {...b} />
        ))}
        {/* Link start points drawn last so they sit on top of the box edges. */}
        {[...boxes].flatMap(([t, b]) =>
          b.rows.map((r, i) =>
            r.col?.target && boxes.has(r.col.target) ? (
              <circle
                key={`${t}-${i}`}
                cx={boxes.get(r.col.target)!.x < b.x && r.col.target !== t ? b.x : b.x + BOX_W}
                cy={b.y + HEAD_H + i * ROW_H + ROW_H / 2}
                r={3}
                fill="#78716c"
              />
            ) : null,
          ),
        )}
      </svg>
    </div>
  );
}

function TableBox({ name, x, y, rows, h }: { name: string; x: number; y: number; rows: Row[]; h: number }) {
  const analytics = TABLES[name].schema === "analytics";
  return (
    <g>
      <rect x={x} y={y} width={BOX_W} height={h} rx={8} fill="#ffffff" stroke="#d6d3d1" />
      <path d={`M${x},${y + 8} a8,8 0 0 1 8,-8 h${BOX_W - 16} a8,8 0 0 1 8,8 v${HEAD_H - 8} h${-BOX_W} z`} fill={analytics ? "#075985" : "#064e3b"} />
      <text x={x + 12} y={y + 20} fontSize={13} fontWeight={600} fill="#ffffff">
        {name}
      </text>
      <text x={x + BOX_W - 10} y={y + 20} fontSize={10} textAnchor="end" fill="#d1fae5" opacity={0.85}>
        {TABLES[name].schema}
      </text>
      {rows.map((r, i) => {
        const ry = y + HEAD_H + i * ROW_H;
        if (r.more !== undefined)
          return (
            <text key="more" x={x + 12} y={ry + 13} fontSize={11} fill="#78716c" fontStyle="italic">
              … {r.more} more columns (see the table list)
            </text>
          );
        const c = r.col!;
        return (
          <g key={c.name}>
            {i > 0 && <line x1={x + 1} x2={x + BOX_W - 1} y1={ry} y2={ry} stroke="#f5f5f4" />}
            <text x={x + 10} y={ry + 13} fontSize={11.5} fontFamily="var(--font-geist-mono), monospace" fill="#1c1917" fontWeight={c.pk ? 700 : 400}>
              {c.pk ? "🔑 " : ""}
              {c.name}
            </text>
            <text x={x + BOX_W - 10} y={ry + 13} fontSize={10.5} textAnchor="end" fill={c.target ? "#065f46" : "#a8a29e"}>
              {c.target ? `${c.logical ? "⇢" : "→"} ${c.target}` : c.type}
            </text>
          </g>
        );
      })}
    </g>
  );
}
