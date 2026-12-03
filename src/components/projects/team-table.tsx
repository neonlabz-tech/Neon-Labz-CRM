"use client";

import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { tableStyles } from "@/components/ui/data-table";
import { cn } from "@/lib/utils";

export type TeamItem = { code: string; title: string; project: string; projectCode: string; statusLabel: string; tone: "success" | "info" | "warning" | "brand"; dueDate: string; late: boolean };
export type TeamRow = { username: string; name: string; other: boolean; todo: number; doing: number; review: number; overdue: number; done: number; /** Share of their tasks finished or sent for review, 0 to 100. */ progress: number; items: TeamItem[] };

const TH = "whitespace-nowrap px-3 py-3";
const TD = "whitespace-nowrap px-3 py-3 align-middle text-ink/90";
const HEADERS = ["Emp ID", "Employee", "To do", "In progress", "Ready for review", "Overdue", "Done (30 days)", "Progress", ""];

/** The people a Project Manager or Marketing head monitors. The arrow (or the name) opens what each person is working on. */
export function TeamTable({ rows }: { rows: TeamRow[] }) {
  const [open, setOpen] = useState<string[]>([]);
  const toggle = (id: string) => setOpen((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]));
  return (
    <div className={tableStyles.shell}>
      <table className={tableStyles.table}>
        <thead className={tableStyles.head}>
          <tr>{HEADERS.map((h, i) => <th key={i} className={cn(TH, i === 0 && "pl-6", i >= 2 && i <= 7 && "text-center", i === HEADERS.length - 1 && "pr-6")}>{h}</th>)}</tr>
        </thead>
        <tbody className={tableStyles.body}>
          {rows.map((r) => {
            const shown = open.includes(r.username);
            return [
              <tr key={r.username} className={tableStyles.row}>
                <td className={cn(TD, "pl-6")}>{r.username}</td>
                <td className={TD}>
                  <button type="button" onClick={() => toggle(r.username)} className="font-semibold text-brand-700 hover:underline" aria-expanded={shown}>{r.name}</button>
                  {r.other && <span className="ml-2"><Badge tone="warning">Other</Badge></span>}
                </td>
                <td className={cn(TD, "text-center")}>{r.todo}</td>
                <td className={cn(TD, "text-center")}>{r.doing}</td>
                <td className={cn(TD, "text-center")}>{r.review}</td>
                <td className={cn(TD, "text-center")}>{r.overdue ? <Badge tone="danger">{r.overdue}</Badge> : 0}</td>
                <td className={cn(TD, "text-center font-bold")}>{r.done}</td>
                <td className={cn(TD, "min-w-36")}>
                  <div className="flex items-center gap-2" title={`${r.progress}% of their tasks are finished or sent for review`}>
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-line"><span className="block h-full rounded-full bg-brand-500" style={{ width: `${r.progress}%` }} /></span>
                    <span className="w-9 text-right text-xs font-semibold text-ink">{r.progress}%</span>
                  </div>
                </td>
                <td className={cn(TD, "pr-6")}>
                  <button type="button" onClick={() => toggle(r.username)} aria-label={`${shown ? "Hide" : "Show"} tasks of ${r.name}`} className="grid h-7 w-7 place-items-center rounded-lg text-muted hover:bg-brand-50">
                    <ChevronDown className={cn("h-4 w-4 transition-transform", shown && "rotate-180")} aria-hidden="true" />
                  </button>
                </td>
              </tr>,
              shown && (
                <tr key={`${r.username}-tasks`} className="bg-brand-50/30">
                  <td colSpan={HEADERS.length} className="px-6 py-4">
                    {r.items.length === 0 ? <p className="text-sm text-muted">No tasks right now.</p> : (
                      <ul className="grid gap-2">
                        {r.items.map((t) => (
                          <li key={t.code} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                            <span className="min-w-0">
                              <span className="font-medium text-ink">{t.title}</span>
                              {t.project && <span className="text-muted"> · {t.projectCode ? <Link prefetch={false} className="hover:underline" href={`/projects/${t.projectCode}`}>{t.project}</Link> : t.project}</span>}
                            </span>
                            <span className="flex items-center gap-2">
                              {t.dueDate && <span className={cn("text-xs", t.late ? "font-semibold text-danger" : "text-muted")}>Due {t.dueDate}</span>}
                              {t.late && <Badge tone="danger">Overdue</Badge>}
                              <Badge tone={t.tone}>{t.statusLabel}</Badge>
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                </tr>
              ),
            ];
          })}
        </tbody>
      </table>
    </div>
  );
}
