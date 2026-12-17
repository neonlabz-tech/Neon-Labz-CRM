import { ArrowRight, CheckCheck, Clock3, FolderKanban, History as HistoryIcon, ListTodo } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/ui/card";
import { Pagination } from "@/components/ui/list-controls";
import { requireAction } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { pageOf, limitOf, skipOf, type SearchParams } from "@/lib/pagination";
import { TASK_STATUS, type TaskStatus } from "@/lib/projects";
import { Audit } from "@/models/audit";

export const metadata = { title: "History" };

type Detail = { task?: string; project?: string; milestone?: string; from?: string; to?: string };
const label = (status?: string) => TASK_STATUS[status as TaskStatus] ?? status ?? "";

/** Each status has its own colour, so a move can be read at a glance. */
const CHIP: Record<string, string> = {
  "not-started": "bg-slate-100 text-slate-700",
  "in-progress": "bg-blue-100 text-blue-700",
  completed: "bg-violet-100 text-violet-700",
  waiting: "bg-amber-100 text-amber-800",
  done: "bg-emerald-100 text-emerald-700",
};
const chip = (status?: string) => CHIP[status ?? ""] ?? "bg-slate-100 text-slate-700";
const ACCENT: Record<string, string> = { "not-started": "bg-slate-100 text-slate-600", "in-progress": "bg-blue-100 text-blue-700", completed: "bg-violet-100 text-violet-700", waiting: "bg-amber-100 text-amber-700", done: "bg-emerald-100 text-emerald-700" };

const TZ = "Asia/Colombo";
const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
const clock = (d: Date) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ }).format(d);

export default async function HistoryPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireAction("tasks.work");
  const page = pageOf(await searchParams);
  const filter = { actor: user.username, action: "task.status" };
  const todayKey = dayKey(new Date());
  const yesterdayKey = new Date(new Date(`${todayKey}T12:00:00Z`).getTime() - 86_400_000).toISOString().slice(0, 10);
  const todayStart = new Date(`${todayKey}T00:00:00+05:30`);
  const title = (key: string) => (key === todayKey ? "Today" : key === yesterdayKey ? "Yesterday" : new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${key}T12:00:00Z`)));

  await connectDb();
  const [rows, total, today, review, finished] = await Promise.all([
    Audit.find(filter).select("detail createdAt").sort({ createdAt: -1 }).skip(skipOf(page)).limit(limitOf(page)).lean(),
    Audit.countDocuments(filter),
    Audit.countDocuments({ ...filter, createdAt: { $gte: todayStart } }),
    Audit.countDocuments({ ...filter, createdAt: { $gte: todayStart }, "detail.to": "completed" }),
    Audit.countDocuments({ ...filter, createdAt: { $gte: todayStart }, "detail.to": "done" }),
  ]);

  const days: { key: string; list: typeof rows }[] = [];
  for (const row of rows) {
    const key = dayKey(row.createdAt);
    const last = days[days.length - 1];
    if (last && last.key === key) last.list.push(row);
    else days.push({ key, list: [row] });
  }

  const tiles = [
    { label: "Moved today", value: today, Icon: ListTodo, color: "border-indigo-200 bg-indigo-50 text-indigo-700" },
    { label: "Sent for review today", value: review, Icon: Clock3, color: "border-violet-200 bg-violet-50 text-violet-700" },
    { label: "Marked done today", value: finished, Icon: CheckCheck, color: "border-emerald-200 bg-emerald-50 text-emerald-700" },
    { label: "All moves", value: total, Icon: HistoryIcon, color: "border-sky-200 bg-sky-50 text-sky-700" },
  ];

  return (
    <>
      <PageHeader title="History" subtitle="Every time you moved a task, newest first." />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map(({ label: text, value, Icon, color }) => (
          <div key={text} className={`flex items-center gap-3 rounded-2xl border p-4 ${color}`}>
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/70"><Icon className="h-5 w-5" /></span>
            <div className="min-w-0">
              <p className="text-2xl font-extrabold leading-none">{value}</p>
              <p className="mt-1 truncate text-xs font-semibold opacity-80">{text}</p>
            </div>
          </div>
        ))}
      </div>
      {rows.length === 0 ? <EmptyState title="Nothing yet" text="Move a task on a project board and it shows up here." /> : (
        <div className="space-y-5">
          {days.map((day) => (
            <section key={day.key}>
              <h2 className="mb-2 flex items-center gap-2 px-1 text-xs font-bold uppercase tracking-wide text-muted">{title(day.key)}<span className="rounded-full bg-white px-2 py-0.5 text-[11px] normal-case tracking-normal text-muted shadow-sm">{day.list.length}</span></h2>
              <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white shadow-[0_8px_24px_rgba(28,33,66,0.10),0_2px_6px_rgba(28,33,66,0.06)]">
                {day.list.map((row) => {
                  const d = row.detail as Detail;
                  return (
                    <li key={String(row._id)} className="flex items-start gap-3.5 px-4 py-3.5">
                      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${ACCENT[d.to ?? ""] ?? "bg-slate-100 text-slate-600"}`}><FolderKanban className="h-[18px] w-[18px]" /></span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold leading-snug">{d.task}</p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                          <span className={`rounded-full px-2.5 py-1 font-bold ${chip(d.from)}`}>{label(d.from)}</span>
                          <ArrowRight className="h-3.5 w-3.5 text-muted" />
                          <span className={`rounded-full px-2.5 py-1 font-bold ${chip(d.to)}`}>{label(d.to)}</span>
                        </div>
                        {(d.project || d.milestone) && <p className="mt-1.5 truncate text-xs text-muted">{d.project}{d.milestone ? ` · ${d.milestone}` : ""}</p>}
                      </div>
                      <span className="shrink-0 pt-1 text-xs font-semibold tabular-nums text-muted">{clock(row.createdAt)}</span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
      <Pagination page={page} total={total} query={{}} />
    </>
  );
}
