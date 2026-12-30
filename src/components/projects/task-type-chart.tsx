"use client";

import { useState } from "react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export type TypeBar = { id: string; label: string; value: number; names: string[] };

/** Every row has the same blue: a very light background, a thin border and the bar. */
const TONE = { bar: "#4472c4", bg: "#f1f5fc", border: "#bcd0f0" } as const;

/** A round top for the scale and the lines to draw: 0, step, 2 x step ... top. */
function scaleFor(max: number) {
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000].find((s) => max / s <= 6) ?? 1000;
  const top = Math.max(step, Math.ceil(max / step) * step);
  const ticks: number[] = [];
  for (let v = 0; v <= top; v += step) ticks.push(v);
  return { top, ticks };
}

/** Bar chart with the bars lying down: one row and one blue bar per kind of work, with a scale underneath. Picking a row lists some of its tasks. */
export function TaskTypeChart({ title, data, asOf, empty = "No tasks assigned to you yet." }: { title: string; data: TypeBar[]; asOf?: string; empty?: string }) {
  const [picked, setPicked] = useState(() => (data.find((d) => d.value > 0) ?? data[0])?.id ?? "");
  const chosen = data.find((d) => d.id === picked) ?? data[0];
  const { top, ticks } = scaleFor(Math.max(0, ...data.map((d) => d.value)));
  const total = data.reduce((sum, d) => sum + d.value, 0);
  return (
    <Card className="overflow-hidden bg-[#f7f8fc]">
      <h2 className="text-center text-lg font-bold text-ink">{title}</h2>
      <p className="mb-5 text-center text-xs font-bold text-muted">{total} {total === 1 ? "task" : "tasks"} counted{asOf ? ` · checked at ${asOf}` : ""}</p>
      {/* One row for each kind of work: its name, then a bar that grows to the right with the number at the end. Picking a row lists some of its tasks. */}
      <ul className="space-y-2">
        {data.map((d) => {
          const selected = d.id === chosen?.id;
          const tone = TONE;
          return (
            <li key={d.id}>
              <button type="button" onClick={() => setPicked(d.id)} aria-pressed={selected} title={`${d.label}: ${d.value}`} className={cn("grid w-full grid-cols-1 items-center gap-1 rounded-xl border px-3 py-2 text-left transition-shadow sm:grid-cols-[13rem_1fr] sm:gap-3", selected ? "shadow-[0_3px_10px_rgba(0,0,0,0.16)]" : "hover:shadow-sm")} style={{ background: tone.bg, borderColor: selected ? tone.bar : tone.border, borderWidth: selected ? 2 : 1 }}>
                <span className="text-xs font-bold leading-tight text-ink sm:text-[13px]">{d.label}</span>
                <span className="flex items-center gap-2">
                  <span className="relative h-5 min-w-0 flex-1 overflow-hidden rounded-r-md bg-white/70">
                    <i className="absolute inset-y-0 left-0 block rounded-r-md transition-all" style={{ width: `${(d.value / top) * 100}%`, minWidth: d.value ? "4px" : 0, background: tone.bar }} />
                  </span>
                  <strong className="w-7 shrink-0 text-right text-sm font-bold text-ink">{d.value}</strong>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mt-1 hidden justify-between text-[11px] font-bold text-muted sm:ml-[13.75rem] sm:mr-12 sm:flex" aria-hidden>
        {ticks.map((v) => <span key={v}>{v}</span>)}
      </div>
      {total === 0 && <p className="mt-4 text-center text-sm text-muted">{empty}</p>}
      {chosen && chosen.value > 0 && (
        <div className="mt-5">
          <p className="mb-2 text-sm"><strong>{chosen.label}</strong> <span>· {chosen.value}</span></p>
          <ul className="space-y-1 rounded-xl bg-white p-3 text-sm font-bold" aria-live="polite">
            {chosen.names.slice(0, 4).map((name, index) => <li key={`${name}-${index}`} className="truncate">{name}</li>)}
            {chosen.value > 4 && <li>+{chosen.value - 4} more</li>}
          </ul>
        </div>
      )}
    </Card>
  );
}
