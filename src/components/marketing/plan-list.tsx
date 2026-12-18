"use client";

import { FileText, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { ConfirmButton } from "@/components/ui/confirm";
import { DataTable } from "@/components/ui/data-table";
import { PdfLink } from "@/components/ui/pdf-link";
import { cn } from "@/lib/utils";
import { deletePlansAction } from "@/server/marketing-actions";

export type PlanRow = { id: string; title: string; client: string; period: string; done: number; total: number; updated: string };

const tool = "inline-flex h-9 items-center gap-2 rounded-xl border border-line bg-white px-3 text-xs font-semibold text-ink transition-colors hover:bg-brand-50 [&_svg]:h-4 [&_svg]:w-4";
const off = "pointer-events-none opacity-45";

/**
 * The content plans, with a tick box on each row. What can be done with the ticked plans sits in a bar above the table:
 * PDF and Edit work on one plan, Delete on any number.
 */
export function PlanList({ rows, manage }: { rows: PlanRow[]; manage: boolean }) {
  const [picked, setPicked] = useState<string[]>([]);
  const ids = rows.map((r) => r.id);
  // A plan that was deleted or filtered away is no longer ticked.
  const chosen = picked.filter((id) => ids.includes(id));
  const all = ids.length > 0 && chosen.length === ids.length;
  const one = chosen.length === 1 ? chosen[0] : null;
  const toggle = (id: string) => setPicked(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-white px-3 py-2.5 shadow-[0_1px_2px_rgba(28,33,66,0.04)]">
        <label className="mr-1 flex cursor-pointer items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={all} onChange={() => setPicked(all ? [] : ids)} className="h-4 w-4 accent-[var(--color-brand-600)]" aria-label="Select all plans" />
          {chosen.length ? `${chosen.length} selected` : "Select all"}
        </label>
        {one ? <PdfLink kind="plan" id={one} label="PDF" /> : <span className={cn(tool, off)} aria-disabled="true"><FileText />PDF</span>}
        {manage && (
          <>
            {one ? <Link prefetch={false} href={`/marketing/plans/${one}`} className={tool}><Pencil />Edit</Link> : <span className={cn(tool, off)} aria-disabled="true"><Pencil />Edit</span>}
            {chosen.length ? (
              <ConfirmButton
                icon={<Trash2 className="h-4 w-4" />}
                label={`Delete ${chosen.length} plan${chosen.length === 1 ? "" : "s"}`}
                title={chosen.length === 1 ? "Delete this plan?" : `Delete these ${chosen.length} plans?`}
                text="This cannot be undone."
                confirmLabel="Delete"
                run={() => { const ask = chosen; setPicked([]); return deletePlansAction(ask); }}
              />
            ) : <span className={cn(tool, off)} aria-disabled="true"><Trash2 />Delete</span>}
          </>
        )}
        {!chosen.length && <span className="text-xs text-muted">Tick a plan to open its PDF{manage ? ", edit it or delete it" : ""}.</span>}
      </div>
      <DataTable
        rows={rows}
        rowKey={(r) => r.id}
        rowClass={(r) => (chosen.includes(r.id) ? "bg-brand-50" : undefined)}
        columns={[
          { header: "Plan", cell: (r) => (
            <label className="flex cursor-pointer items-center gap-3">
              <input type="checkbox" checked={chosen.includes(r.id)} onChange={() => toggle(r.id)} className="h-4 w-4 shrink-0 accent-[var(--color-brand-600)]" aria-label={`Select ${r.title}`} />
              <span>{r.title}</span>
            </label>
          ) },
          { header: "Client", cell: (r) => r.client },
          { header: "Period", cell: (r) => r.period },
          { header: "Progress", cell: (r) => (r.total === 0 ? "—" : r.done === r.total ? <Badge tone="success">Completed · {r.done}/{r.total}</Badge> : <span>{r.done}/{r.total} posted</span>) },
          { header: "Updated", cell: (r) => r.updated },
        ]}
      />
    </>
  );
}
