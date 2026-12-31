"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/** One button for each person, with the picked person's own action on the right; only the picked person's part is shown. */
export function PersonTabs({ tabs }: { tabs: { id: string; label: string; action: React.ReactNode; content: React.ReactNode }[] }) {
  const [picked, setPicked] = useState(tabs[0]?.id ?? "");
  const current = tabs.find((t) => t.id === picked) ?? tabs[0];
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {tabs.map((t) => <button key={t.id} type="button" aria-pressed={t.id === current?.id} onClick={() => setPicked(t.id)} className={cn("h-9 rounded-xl border px-4 text-sm font-semibold", t.id === current?.id ? "brand-gradient border-transparent text-white" : "border-line bg-white hover:bg-brand-50")}>{t.label}</button>)}
        </div>
        <div key={current?.id}>{current?.action}</div>
      </div>
      <div key={current?.id}>{current?.content}</div>
    </>
  );
}
