import Link from "next/link";
import { Suspense } from "react";
import { AlertTriangle, BarChart3, ListChecks } from "lucide-react";
import { CompanyThanks } from "@/components/company-thanks";
import { StartDay } from "@/components/start-day";
import { PageHeader } from "@/components/ui/card";
import { requireAction } from "@/lib/auth";
import { addDays, ISO_DATE, todayISO } from "@/lib/dates";
import { connectDb } from "@/lib/db";
import { MONTHS } from "@/lib/finance";
import { param, type SearchParams } from "@/lib/pagination";
import { TASK_STATUS } from "@/lib/projects";
import { OVERDUE_PENALTY, lateTasksOf } from "@/lib/productivity";
import { cn, formatDay } from "@/lib/utils";
import { Task } from "@/models/task";

export const metadata = { title: "Productivity" };

/** A card like the ones in the design: a header with an icon, and a soft panel inside. */
function Panel({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col rounded-3xl border border-line bg-white p-2 shadow-[0_8px_24px_rgba(76,29,149,0.08)]">
      <header className="flex items-center gap-3 px-4 py-3">
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-ink text-white">{icon}</span>
        <h2 className="text-lg font-semibold">{title}</h2>
      </header>
      <div className="flex min-w-0 flex-1 flex-col rounded-2xl bg-[#f6f6fa] p-3 sm:p-5">{children}</div>
    </section>
  );
}

/** A bar chart like a spreadsheet's: a scale on the left, lines across, one label under every bar. */
function BarChart({ items, label, showValues = false, showScale = true }: { items: { key: string; label: string; n: number }[]; label: string; showValues?: boolean; showScale?: boolean }) {
  const top = Math.max(1, ...items.map((i) => i.n));
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find((s) => top / s <= 5) ?? 1000;
  const ticks = Array.from({ length: Math.ceil(top / step) + 1 }, (_, i) => i * step);
  const ceiling = ticks[ticks.length - 1] ?? step;
  // With many bars only some of the labels fit; the rest are left out instead of being cut.
  const few = items.length <= 7;
  const every = items.length > 12 ? Math.ceil(items.length / 6) : items.length > 7 ? 2 : 1;
  return (
    <div className="flex min-w-0 gap-1.5 sm:gap-2" role="img" aria-label={label}>
      {showScale && <div className="relative h-40 w-8 shrink-0 text-right text-xs text-muted">
        {ticks.map((t) => <span key={t} className="absolute right-0 -translate-y-1/2" style={{ bottom: `${(t / ceiling) * 100}%` }}>{t}</span>)}
      </div>}
      <div className="min-w-0 flex-1">
        <div className="relative h-40">
          {ticks.map((t) => <div key={t} className={cn("absolute inset-x-0 border-t", t === 0 ? "border-ink/30" : "border-line")} style={{ bottom: `${(t / ceiling) * 100}%` }} />)}
          <div className="absolute inset-0 flex items-end gap-1.5 px-1">
            {items.map((i) => (
              <div key={i.key} className="relative flex h-full min-w-0 flex-1 items-end">
                {showValues && <span className="absolute inset-x-0 text-center text-xs font-semibold" style={{ bottom: `calc(${(i.n / ceiling) * 100}% + 4px)` }}>{i.n}</span>}
                <i className="block w-full rounded-t-sm bg-[#4472c4]" style={{ height: `${(i.n / ceiling) * 100}%`, minHeight: i.n ? undefined : "2px" }} />
              </div>
            ))}
          </div>
        </div>
        <div className="mt-2 flex gap-1.5 px-1">
          {items.map((i, index) => few ? (
            <span key={i.key} className="min-w-0 flex-1 text-center text-[10px] leading-tight text-muted [overflow-wrap:anywhere] sm:text-xs">{i.label}</span>
          ) : (
            <span key={i.key} className="relative h-4 min-w-0 flex-1 text-[10px] text-muted sm:text-xs" title={i.label}>
              {(index % every === 0 || index === items.length - 1) && <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap">{i.label}</span>}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

const RANGES = [["week", "7 days"], ["month", "30 days"], ["year", "12 months"]] as const;

/** Day keys (YYYY-MM-DD) or month keys (YYYY-MM) ending today, oldest first. */
function buckets(range: string, today: string): { key: string; label: string }[] {
  if (range === "year") {
    const [y, m] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
    return Array.from({ length: 12 }, (_, i) => {
      const index = y * 12 + (m - 1) - (11 - i);
      const year = Math.floor(index / 12);
      const month = (index % 12) + 1;
      return { key: `${year}-${String(month).padStart(2, "0")}`, label: `${MONTHS[month - 1]?.slice(0, 3)} ${String(year).slice(2)}` };
    });
  }
  const days = range === "month" ? 30 : 7;
  return Array.from({ length: days }, (_, i) => {
    const key = addDays(today, i - (days - 1));
    return { key, label: key.slice(5) };
  });
}

/** A custom range: one bar a day up to about two months, one bar a month beyond that. */
function customBuckets(from: string, to: string): { key: string; label: string; monthly: boolean }[] {
  const span = Math.round((new Date(`${to}T12:00:00Z`).getTime() - new Date(`${from}T12:00:00Z`).getTime()) / 86400000) + 1;
  if (span <= 62) return Array.from({ length: span }, (_, i) => { const key = addDays(from, i); return { key, label: key.slice(5), monthly: false }; });
  const out: { key: string; label: string; monthly: boolean }[] = [];
  let [y, m] = [Number(from.slice(0, 4)), Number(from.slice(5, 7))];
  const last = `${to.slice(0, 4)}-${to.slice(5, 7)}`;
  for (let guard = 0; guard < 120; guard++) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    out.push({ key, label: `${MONTHS[m - 1]?.slice(0, 3)} ${String(y).slice(2)}`, monthly: true });
    if (key >= last) break;
    m += 1; if (m > 12) { m = 1; y += 1; }
  }
  return out;
}

export default async function ProductivityPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireAction("tasks.work");
  const sp = await searchParams;
  const asked = param(sp, "range");
  const range = asked === "custom" || RANGES.some(([id]) => id === asked) ? asked : "week";
  const today = todayISO();
  let from = today;
  let to = today;
  if (range === "custom") {
    const f = param(sp, "from");
    const t = param(sp, "to");
    from = ISO_DATE.test(f) ? f : addDays(today, -29);
    to = ISO_DATE.test(t) && t <= today ? t : today;
    if (from > to) [from, to] = [to, from];
  }
  const custom = range === "custom" ? customBuckets(from, to) : [];
  const slots: { key: string; label: string }[] = range === "custom" ? custom : buckets(range, today);
  const monthly = range === "year" || Boolean(custom[0]?.monthly);
  const first = slots[0]?.key ?? today;
  const since = new Date(range === "custom" ? `${from}T00:00:00+05:30` : `${monthly ? `${first}-01` : first}T00:00:00+05:30`);
  const until = new Date(range === "custom" ? `${to}T23:59:59.999+05:30` : "2100-01-01T00:00:00Z");

  await connectDb();
  const finished = { $ifNull: ["$completedAt", "$doneAt"] };
  const [perSlot, status, overdue] = await Promise.all([
    Task.aggregate<{ _id: string; n: number }>([
      { $match: { assigneeCode: user.username, status: { $in: ["completed", "waiting", "done"] } } },
      { $addFields: { finishedAt: finished } },
      { $match: { finishedAt: { $gte: since, $lte: until } } },
      { $group: { _id: { $dateToString: { format: monthly ? "%Y-%m" : "%Y-%m-%d", date: "$finishedAt", timezone: "Asia/Colombo" } }, n: { $sum: 1 } } },
    ]),
    Task.aggregate<{ _id: string; n: number }>([{ $match: { assigneeCode: user.username } }, { $group: { _id: "$status", n: { $sum: 1 } } }]),
    Task.countDocuments({ assigneeCode: user.username, status: { $in: ["not-started", "in-progress"] }, dueDate: { $ne: "", $lt: today } }),
  ]);
  const counts = new Map(perSlot.map((r) => [r._id, r.n]));
  const series = slots.map((s) => ({ ...s, n: counts.get(s.key) ?? 0 }));
  const total = series.reduce((sum, s) => sum + s.n, 0);
  const all = status.reduce((sum, s) => sum + s.n, 0);
  const doing = status.find((s) => s._id === "in-progress")?.n ?? 0;
  const late = await lateTasksOf(user.username);

  return (
    <>
      <Suspense fallback={null}><StartDay username={user.username} /></Suspense>
      <Suspense fallback={null}><CompanyThanks username={user.username} /></Suspense>
      <PageHeader title="Productivity" subtitle="How much work you have finished.">
        <div className="flex gap-1 rounded-xl bg-brand-50 p-1">
          {RANGES.map(([id, text]) => (
            <Link prefetch={false} key={id} href={`?range=${id}`} className={cn("rounded-lg px-3 py-1.5 text-sm font-semibold", range === id ? "bg-white text-brand-700 shadow-sm" : "text-muted")}>{text}</Link>
          ))}
          <Link prefetch={false} href="?range=custom" className={cn("rounded-lg px-3 py-1.5 text-sm font-semibold", range === "custom" ? "bg-white text-brand-700 shadow-sm" : "text-muted")}>Custom</Link>
        </div>
      </PageHeader>
      {range === "custom" && (
      <form method="get" className="mb-6 flex flex-wrap items-end gap-2 text-sm">
        <input type="hidden" name="range" value="custom" />
        <label className="grid gap-1 text-xs font-medium text-muted">From<input type="date" name="from" defaultValue={from} max={today} className="rounded-lg border border-line bg-white px-3 py-1.5 text-sm text-ink" /></label>
        <label className="grid gap-1 text-xs font-medium text-muted">To<input type="date" name="to" defaultValue={to} max={today} className="rounded-lg border border-line bg-white px-3 py-1.5 text-sm text-ink" /></label>
        <button className="brand-gradient rounded-lg px-4 py-2 text-sm font-semibold text-white">Apply</button>
      </form>
      )}
      <div className="grid gap-6 lg:grid-cols-2">
      <Panel icon={<ListChecks className="h-4 w-4" />} title="Task counts">
        <div className="min-h-[8.5rem]">
        <p className="text-sm text-muted">Tasks given to you</p>
        <p className="mt-1 text-3xl font-semibold">{all}</p>
        <p className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted">
          <span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full bg-[#6d28d9]" />Finished in this period: <b className="text-ink">{total}</b></span>
          <span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full bg-[#a78bfa]" />Currently doing: <b className="text-ink">{doing}</b></span>
          <span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full bg-[#db2777]" />Overdue: <b className="text-ink">{overdue}</b></span>
        </p>
        </div>
        <div className="mt-6">
          <BarChart label="Tasks by status" showValues items={Object.entries(TASK_STATUS).map(([id, text]) => ({ key: id, label: text, n: status.find((s) => s._id === id)?.n ?? 0 }))} />
        </div>
        <p className="mt-auto pt-5 text-sm text-muted">Every task given to you, by where it is now.</p>
      </Panel>
      <Panel icon={<BarChart3 className="h-4 w-4" />} title="Tasks finished, day by day">
        <div className="min-h-[8.5rem]">
        <p className="text-sm text-muted">Work completed</p>
        <p className="mt-1 text-3xl font-semibold">Day by day</p>
        <p className="mt-3 flex items-center gap-2 text-xs text-muted"><i className="h-2.5 w-2.5 rounded-full bg-[#4472c4]" />Tasks finished each day: {series[0]?.label} to {series[series.length - 1]?.label}</p>
        </div>
        <div className="mt-6">
          <BarChart label="Tasks finished each day" showScale={false} items={series.map((s) => ({ key: s.key, label: s.label, n: s.n }))} />
        </div>
        <p className="mt-auto pt-5 text-sm text-muted">A taller bar means more tasks finished that day.</p>
      </Panel>
      </div>
      <div className="mt-6">
        <Panel icon={<AlertTriangle className="h-4 w-4" />} title="Late tasks">
          {late.length === 0 ? (
            <p className="text-sm text-muted">No late tasks.</p>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {late.map((t, i) => (
                <li key={i} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
                  <span className="min-w-20 rounded bg-white px-2 py-0.5 text-center font-mono text-xs font-bold">{t.code || "Company"}</span>
                  <span className="min-w-0 flex-1 truncate text-muted" title={t.title}>{t.project || t.title}</span>
                  <span className={cn("rounded-md px-2 py-0.5 text-xs font-bold", t.finished ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700")}>{t.finished ? "Done" : "Open"}</span>
                  <span className="text-muted">Due {formatDay(t.due)}{t.finished ? ` · finished ${formatDay(t.finished)}` : ""}</span>
                  <span className="w-8 text-right font-bold text-danger">−{t.days * OVERDUE_PENALTY}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
