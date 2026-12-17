"use client";

import { useState } from "react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export type TypeBar = { id: string; label: string; value: number; names: string[] };

const BLUE = "#4472c4";

/** A round top for the scale and the lines to draw: 0, step, 2 x step ... top. */
function scaleFor(max: number) {
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000].find((s) => max / s <= 6) ?? 1000;
  const top = Math.max(step, Math.ceil(max / step) * step);
  const ticks: number[] = [];
  for (let v = 0; v <= top; v += step) ticks.push(v);
  return { top, ticks };
}

/** Plain column chart: a scale on the left, grid lines, one blue column per kind of work. Picking a column lists some of its tasks. */
export function TaskTypeChart({ title, data, asOf }: { title: string; data: TypeBar[]; asOf?: string }) {
  const [picked, setPicked] = useState(() => (data.find((d) => d.value > 0) ?? data[0])?.id ?? "");
  const chosen = data.find((d) => d.id === picked) ?? data[0];
  const { top, ticks } = scaleFor(Math.max(0, ...data.map((d) => d.value)));
  const total = data.reduce((sum, d) => sum + d.value, 0);
  return (
    <Card className="overflow-hidden bg-[#f7f8fc]">
      <h2 className="text-center text-lg font-bold text-ink">{title}</h2>
      <p className="mb-5 text-center text-xs font-bold text-muted">{total} {total === 1 ? "task" : "tasks"} counted{asOf ? ` · checked at ${asOf}` : ""}</p>
      <div className="flex">
        <div className="relative h-60 w-9 shrink-0" aria-hidden>
          {ticks.map((v) => <span key={v} className="absolute right-2 translate-y-1/2 text-xs font-bold text-ink" style={{ bottom: `${(v / top) * 100}%` }}>{v}</span>)}
        </div>
        <div className="relative h-60 min-w-0 flex-1 border-b border-ink/40">
          {ticks.filter((v) => v > 0).map((v) => <i key={v} className="absolute inset-x-0 border-t border-ink/10" style={{ bottom: `${(v / top) * 100}%` }} />)}
          <ul className="absolute inset-0 flex gap-1.5 px-1 sm:gap-3 sm:px-2">
            {data.map((d) => {
              const selected = d.id === chosen?.id;
              return (
                <li key={d.id} className="min-w-0 flex-1">
                  <button type="button" onClick={() => setPicked(d.id)} aria-pressed={selected} title={`${d.label}: ${d.value}`} className="flex h-full w-full items-end justify-center">
                    <span className={cn("relative block w-full max-w-[4.5rem] transition-all", selected ? "brightness-90" : "hover:brightness-95")} style={{ height: `${(d.value / top) * 100}%`, background: BLUE }}>
                      <strong className="absolute -top-5 left-1/2 -translate-x-1/2 text-xs font-bold text-ink">{d.value}</strong>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <ul className="ml-9 flex gap-1.5 px-1 pt-2 sm:gap-3 sm:px-2">
        {data.map((d) => <li key={d.id} className={cn("min-w-0 flex-1 text-center text-[10px] font-bold leading-tight text-ink md:text-[11px] xl:text-xs")}>{d.label}</li>)}
      </ul>
      {total === 0 && <p className="mt-4 text-center text-sm text-muted">No tasks assigned to you yet.</p>}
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
