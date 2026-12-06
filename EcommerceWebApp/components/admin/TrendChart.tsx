"use client";

import { useEffect, useId, useRef, useState } from "react";

// One measure over time: a 2px line over a 10% wash, recessive hairline grid, crosshair + tooltip
// that snaps to the nearest day (pointer or arrow keys), and a table view of every value.
// Two measures with different scales get two of these, never one chart with two y-axes.

export interface TrendPoint {
  day: string; // YYYY-MM-DD
  value: number;
}

const HEIGHT = 168;
const PAD = { top: 12, right: 12, bottom: 24, left: 48 };
const SERIES = "#257de0";
const GRID = "#e7e7e7";
const AXIS = "#c2c2c2";
const INK_2 = "#666666";

const FORMATS = {
  count: {
    value: (n: number) => n.toLocaleString("en-US"),
    axis: (n: number) => (n >= 10_000 ? new Intl.NumberFormat("en-US", { notation: "compact" }).format(n) : n.toLocaleString("en-US")),
  },
  money: {
    value: (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" }),
    axis: (n: number) =>
      n >= 10_000
        ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact" }).format(n)
        : n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }),
  },
};

const dayLabel = (day: string, opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }) =>
  new Date(`${day}T00:00:00`).toLocaleDateString("en-US", opts);

/** Up to five round ticks from 0 to just above max. */
function niceTicks(max: number): number[] {
  if (max <= 0) return [0, 1];
  const rough = max / 4;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= rough) ?? 10 * pow;
  const ticks: number[] = [];
  for (let v = 0; v < max + step; v += step) ticks.push(v);
  return ticks;
}

export function TrendChart({ title, points, unit }: { title: string; points: TrendPoint[]; unit: keyof typeof FORMATS }) {
  const { value: format, axis: axisFormat } = FORMATS[unit];
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState<number | null>(null);
  const tableId = useId();

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(280, Math.round(entry.contentRect.width))));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const n = points.length;
  const ticks = niceTicks(Math.max(0, ...points.map((p) => p.value)));
  const yMax = ticks[ticks.length - 1];
  const plotW = width - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const y = (v: number) => PAD.top + plotH - (v / yMax) * plotH;

  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const area = n ? `${line} L${x(n - 1).toFixed(1)},${y(0)} L${x(0).toFixed(1)},${y(0)} Z` : "";
  const labelIdx = n > 2 ? [0, Math.floor((n - 1) / 2), n - 1] : points.map((_, i) => i);
  const last = n ? points[n - 1] : null;

  const pick = (clientX: number, svg: SVGSVGElement) => {
    const rect = svg.getBoundingClientRect();
    const rel = clientX - rect.left - PAD.left;
    setActive(Math.min(n - 1, Math.max(0, Math.round((rel / plotW) * (n - 1)))));
  };

  const hovered = active !== null ? points[active] : null;
  const tipLeft = active !== null ? Math.min(Math.max(x(active), 70), width - 70) : 0;

  return (
    <figure className="rounded-2xl border border-stone-200 bg-white p-5">
      <figcaption className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-medium text-stone-900">{title}</span>
        {last && (
          <span className="text-xs text-[#666666]">
            Today so far: <b className="font-semibold text-stone-900">{format(last.value)}</b>
          </span>
        )}
      </figcaption>
      <div ref={boxRef} className="relative mt-3">
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          aria-label={`${title}, daily, ${n} days. Use the left and right arrow keys to read each day.`}
          tabIndex={0}
          className="block touch-none outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 rounded"
          onPointerMove={(e) => pick(e.clientX, e.currentTarget)}
          onPointerDown={(e) => pick(e.clientX, e.currentTarget)}
          onPointerLeave={() => setActive(null)}
          onBlur={() => setActive(null)}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
              e.preventDefault();
              const step = e.key === "ArrowLeft" ? -1 : 1;
              setActive((a) => Math.min(n - 1, Math.max(0, (a ?? (step > 0 ? -1 : n)) + step)));
            }
          }}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? AXIS : GRID} strokeWidth={1} />
              <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill={INK_2} style={{ fontVariantNumeric: "tabular-nums" }}>
                {axisFormat(t)}
              </text>
            </g>
          ))}
          {labelIdx.map((i) => (
            <text key={i} x={x(i)} y={HEIGHT - 6} fontSize={11} fill={INK_2} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"}>
              {dayLabel(points[i].day)}
            </text>
          ))}
          <path d={area} fill={SERIES} fillOpacity={0.1} />
          <path d={line} fill="none" stroke={SERIES} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {last && <circle cx={x(n - 1)} cy={y(last.value)} r={4} fill={SERIES} stroke="#ffffff" strokeWidth={2} />}
          {hovered && active !== null && (
            <g pointerEvents="none">
              <line x1={x(active)} x2={x(active)} y1={PAD.top} y2={PAD.top + plotH} stroke={AXIS} strokeWidth={1} />
              <circle cx={x(active)} cy={y(hovered.value)} r={4} fill={SERIES} stroke="#ffffff" strokeWidth={2} />
            </g>
          )}
        </svg>
        {hovered && (
          <div
            className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-lg border border-black/10 bg-white px-3 py-2 text-xs shadow-md"
            style={{ left: tipLeft }}
            aria-live="polite"
          >
            <div className="flex items-center gap-2">
              <span className="inline-block h-0.5 w-3 rounded" style={{ background: SERIES }} aria-hidden />
              <span className="text-sm font-semibold text-stone-900">{format(hovered.value)}</span>
            </div>
            <div className="mt-0.5 text-[#666666]">{dayLabel(hovered.day, { weekday: "short", month: "short", day: "numeric" })}</div>
          </div>
        )}
      </div>
      <details className="mt-2 text-xs text-[#666666]">
        <summary className="cursor-pointer select-none hover:text-stone-900" aria-controls={tableId}>
          Show as table
        </summary>
        <div className="mt-2 max-h-56 overflow-y-auto">
          <table id={tableId} className="w-full text-left">
            <thead>
              <tr className="border-b border-stone-200">
                <th className="py-1 font-medium">Day</th>
                <th className="py-1 text-right font-medium">{title}</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {points.map((p) => (
                <tr key={p.day} className="border-b border-stone-100">
                  <td className="py-1">{dayLabel(p.day, { weekday: "short", month: "short", day: "numeric" })}</td>
                  <td className="py-1 text-right text-stone-900">{format(p.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
