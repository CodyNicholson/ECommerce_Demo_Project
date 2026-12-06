import type { ReactNode } from "react";
import { PARTICIPANTS, type Flow, type FlowStep } from "@/lib/how-it-works/flows";

// A sequence diagram drawn as SVG: participants across the top, time running down, one numbered row
// per message. Analytics events are green so the reader can see where data is captured.

const COL_W = 180;
const GUTTER = 34; // step numbers
const HEAD_H = 50;
const ROW_H = 38;
const TOP = HEAD_H + 22;

export const SEQ_COLORS = {
  call: "#44403c", // stone-700
  reply: "#a8a29e", // stone-400
  event: "#047857", // emerald-700
  note: "#b45309", // amber-700
};

export function SequenceDiagram({ flow }: { flow: Flow }) {
  const ids = flow.participants;
  const cx = (id: string) => GUTTER + ids.indexOf(id as never) * COL_W + COL_W / 2;
  const width = GUTTER + ids.length * COL_W;
  const height = TOP + flow.steps.length * ROW_H + 16;
  const marker = (kind: string) => `url(#${flow.id}-${kind})`;

  return (
    <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white p-3">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        style={{ minWidth: Math.min(width, 640), maxWidth: width * 1.15 }}
        role="img"
        aria-label={`Sequence diagram: ${flow.title}. ${flow.steps.length} steps between ${ids.map((i) => PARTICIPANTS[i].label).join(", ")}.`}
        className="mx-auto block"
      >
        <defs>
          {(["call", "reply", "event"] as const).map((k) => (
            <marker key={k} id={`${flow.id}-${k}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" fill={SEQ_COLORS[k]} />
            </marker>
          ))}
        </defs>

        {/* Participants and their lifelines */}
        {ids.map((id) => {
          const p = PARTICIPANTS[id];
          const x = cx(id);
          const analytics = id === "tracker";
          return (
            <g key={id}>
              <line x1={x} x2={x} y1={HEAD_H} y2={height - 8} stroke="#d6d3d1" strokeDasharray="4 4" />
              <rect x={x - COL_W / 2 + 10} y={4} width={COL_W - 20} height={HEAD_H - 8} rx={10} fill={analytics ? "#ecfdf5" : "#fafaf9"} stroke={analytics ? "#6ee7b7" : "#d6d3d1"} />
              <text x={x} y={24} textAnchor="middle" fontSize={13} fontWeight={600} fill="#1c1917">
                {p.label}
              </text>
              <text x={x} y={39} textAnchor="middle" fontSize={11} fill="#78716c">
                {p.sub}
              </text>
            </g>
          );
        })}

        {flow.steps.map((s, i) => (
          <Step key={i} step={s} n={i + 1} y={TOP + i * ROW_H + ROW_H / 2} cx={cx} ids={ids} marker={marker} />
        ))}
      </svg>
    </div>
  );
}

function Step({ step, n, y, cx, ids, marker }: { step: FlowStep; n: number; y: number; cx: (id: string) => number; ids: string[]; marker: (k: string) => string }) {
  const color = SEQ_COLORS[step.kind];
  const x1 = cx(step.from);
  const x2 = cx(step.to);
  const label = step.kind === "event" ? `📊 ${step.label}` : step.label;
  // White halo keeps labels readable where they cross lifelines.
  const halo = { paintOrder: "stroke" as const, stroke: "#ffffff", strokeWidth: 4, strokeLinejoin: "round" as const };

  let body;
  if (step.kind === "note") {
    const a = Math.min(ids.indexOf(step.from), ids.indexOf(step.to));
    const b = Math.max(ids.indexOf(step.from), ids.indexOf(step.to));
    // At least as wide as its text (about 6.2px a character at this size), centered on the columns it spans.
    const center = (cx(ids[a]) + cx(ids[b])) / 2;
    const half = Math.max((cx(ids[b]) - cx(ids[a]) + COL_W) / 2 - 14, (step.label.length * 6.2) / 2 + 12);
    // Keep it inside the drawing: shift right of the step numbers, or left of the right edge.
    const shift = Math.max(0, GUTTER + 4 - (center - half)) - Math.max(0, center + half - (GUTTER + ids.length * COL_W - 4));
    const left = center - half + shift;
    const right = center + half + shift;
    body = (
      <>
        <rect x={left} y={y - 12} width={right - left} height={24} rx={6} fill="#fffbeb" stroke="#fcd34d" />
        <text x={(left + right) / 2} y={y + 4} textAnchor="middle" fontSize={11.5} fill="#78350f">
          {step.label}
        </text>
      </>
    );
  } else if (x1 === x2) {
    // Something a part does by itself: a small loop with the label beside it.
    body = (
      <>
        <path d={`M${x1},${y - 9} h28 v16 h-26`} fill="none" stroke={color} strokeWidth={1.5} markerEnd={marker(step.kind)} />
        <text x={x1 + 36} y={y + 3} fontSize={12} fill="#1c1917" {...halo}>
          {label}
        </text>
      </>
    );
  } else {
    const dir = Math.sign(x2 - x1);
    body = (
      <>
        <line
          x1={x1 + dir * 2}
          x2={x2 - dir * 4}
          y1={y + 5}
          y2={y + 5}
          stroke={color}
          strokeWidth={step.kind === "reply" ? 1.25 : 1.75}
          strokeDasharray={step.kind === "reply" ? "5 4" : undefined}
          markerEnd={marker(step.kind)}
        />
        <text x={(x1 + x2) / 2} y={y - 2} textAnchor="middle" fontSize={12} fill={step.kind === "reply" ? "#57534e" : "#1c1917"} {...halo}>
          {label}
        </text>
      </>
    );
  }

  return (
    <g>
      <circle cx={14} cy={y} r={9} fill={step.kind === "event" ? "#d1fae5" : "#f5f5f4"} />
      <text x={14} y={y + 3.5} textAnchor="middle" fontSize={10} fontWeight={600} fill="#44403c">
        {n}
      </text>
      {body}
    </g>
  );
}

/** The key under the first diagram. */
export function SequenceLegend() {
  const item = (swatch: ReactNode, text: string) => (
    <li className="flex items-center gap-2">
      <svg width={34} height={12} aria-hidden>
        {swatch}
      </svg>
      {text}
    </li>
  );
  return (
    <ul className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-stone-600">
      {item(<line x1={2} x2={32} y1={6} y2={6} stroke={SEQ_COLORS.call} strokeWidth={1.75} />, "A request: one part asks another to do something")}
      {item(<line x1={2} x2={32} y1={6} y2={6} stroke={SEQ_COLORS.reply} strokeWidth={1.25} strokeDasharray="5 4" />, "The answer coming back")}
      {item(<line x1={2} x2={32} y1={6} y2={6} stroke={SEQ_COLORS.event} strokeWidth={1.75} />, "📊 Analytics: something about shopping behavior is recorded")}
      {item(<rect x={2} y={1} width={30} height={10} rx={3} fill="#fffbeb" stroke="#fcd34d" />, "A note: what happens inside one part")}
    </ul>
  );
}
