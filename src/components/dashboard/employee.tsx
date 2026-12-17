import { PeriodFilter } from "@/components/finance/period-filter";
import { connectDb } from "@/lib/db";
import { dateIn, periodNote, timeIn } from "@/lib/dashboard";
import { addDays, hoursLabel, todayISO } from "@/lib/dates";
import { MONTHS, readPeriod } from "@/lib/finance";
import type { SearchParams } from "@/lib/pagination";
import { TASK_STATUS } from "@/lib/projects";
import { lateTasksOf } from "@/lib/productivity";
import { historyProjectIds } from "@/lib/project-access";
import { Project } from "@/models/project";
import { Task } from "@/models/task";
import { Badge } from "@/components/ui/badge";
import { Bars, ChartGrid, Gauge, Hero, Kpis, MiniRing, Panel, PALETTE } from "./widgets";

const finished = (status: string) => status === "completed" || status === "waiting" || status === "done";
const stamp = (task: { completedAt?: Date | null; doneAt?: Date | null }) => task.completedAt ?? task.doneAt ?? null;

export async function EmployeeDashboard({ username, name, sp }: { username: string; name: string; sp: SearchParams }) {
  const today = todayISO();
  const { year, month, prefix } = readPeriod(sp, today);
  await connectDb();
  const time = timeIn(prefix);
  // A task with no start or due date belongs to the month it was created in, so it still shows up on the dashboard.
  const undated: object = { startDate: { $in: ["", null] }, dueDate: { $in: ["", null] }, createdAt: time };
  // Tasks of projects in History stay out of the dashboard.
  const tasks = await Task.find({ assigneeCode: username, projectId: { $nin: await historyProjectIds() }, ...(prefix ? { $or: [...(dateIn(prefix, "startDate", "dueDate").$or as object[]), { completedAt: time }, { doneAt: time }, undated] } : {}) })
    .select("code title projectId status dueDate completedAt doneAt").limit(500).lean();
  const projects = await Project.find({ _id: { $in: [...new Set(tasks.map((t) => String(t.projectId)))] } }).select("name owner").lean();
  const projectName = new Map(projects.map((p) => [String(p._id), p.name]));

  // Today's plan: what is still open and due today or earlier, plus anything already in progress, most urgent first.
  const plan = await Task.find({ assigneeCode: username, projectId: { $nin: await historyProjectIds() }, status: { $in: ["not-started", "in-progress"] }, $or: [{ dueDate: { $ne: "", $lte: today } }, { status: "in-progress" }] })
    .select("code title projectId status dueDate estimatedHours").sort({ dueDate: 1 }).limit(30).lean();
  const planProjects = new Map((await Project.find({ _id: { $in: [...new Set(plan.map((t) => String(t.projectId)))] } }).select("name").lean()).map((p) => [String(p._id), p.name]));
  const unestimated = plan.filter((t) => !t.estimatedHours).length;

  const done = tasks.filter((t) => finished(t.status));
  const percent = tasks.length ? Math.round((done.length / tasks.length) * 100) : 0;
  const open = tasks.filter((t) => !finished(t.status));
  // The same late tasks as the score popup (last 30 days, including tasks finished late), so the two numbers always agree.
  const lateCount = (await lateTasksOf(username)).length;
  const soon = open.filter((t) => t.dueDate >= today && t.dueDate <= addDays(today, 3)).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const count = (status: string) => tasks.filter((t) => t.status === status).length;

  // Finished tasks per day for one month, or per month for a whole year.
  const buckets = new Map<string, number>();
  for (const task of done) {
    const at = stamp(task);
    if (!at) continue;
    const key = at.toISOString().slice(month ? 8 : 5, month ? 10 : 7);
    buckets.set(key, (buckets.get(key) ?? 0) + 1);
  }
  const chart = [...buckets.entries()].sort().map(([key, value], index) => ({ id: key, label: month ? `Day ${Number(key)}` : MONTHS[Number(key) - 1] ?? key, value, color: PALETTE[index % PALETTE.length]! }));

  const list = (rows: typeof tasks, tag: string, tone: "danger" | "brand") => rows.map((task) => (
    <li key={String(task._id)} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
      <span><strong>{task.title}</strong><span className="block text-muted"><span className="font-semibold text-ink">{task.code}</span> · {projectName.get(String(task.projectId)) ?? "Project"} · {task.dueDate}</span></span>
      <Badge tone={tone}>{tag}</Badge>
    </li>
  ));

  return (
    <>
      <PeriodFilter year={year} month={month} basePath="/dashboard" />
      <Hero kicker={name} title="My dashboard" note={`Your tasks and projects for ${periodNote(year, month, MONTHS)}`} badge={`${percent}% finished`} />
      <Kpis items={[
        { label: "Projects", value: projects.length },
        { label: "Assigned tasks", value: tasks.length },
        { label: TASK_STATUS["not-started"], value: count("not-started") },
        { label: TASK_STATUS["in-progress"], value: count("in-progress") },
        { label: "Late tasks", value: lateCount },
      ]} />
      <Panel title="Today's plan" empty={plan.length ? undefined : "Nothing is due today. Pick up your next task."}>
        {plan.length > 0 && (
          <>
            {unestimated > 0 && <p className="mb-2 text-xs text-muted">{unestimated} task{unestimated === 1 ? " has" : "s have"} no estimated hours yet.</p>}
            <ul className="divide-y divide-line">
              {plan.map((task) => (
                <li key={String(task._id)} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                  <span><strong>{task.title}</strong><span className="block text-muted"><span className="font-semibold text-ink">{task.code}</span> · {planProjects.get(String(task.projectId)) ?? "Project"} · due {task.dueDate || "–"} · {task.estimatedHours ? hoursLabel(task.estimatedHours) : "no estimate"}</span></span>
                  <Badge tone={task.dueDate && task.dueDate < today ? "danger" : "brand"}>{task.dueDate && task.dueDate < today ? "Overdue" : task.status === "in-progress" ? "In progress" : "Today"}</Badge>
                </li>
              ))}
            </ul>
          </>
        )}
      </Panel>
      <ChartGrid>
        <div className="flex flex-col [&>*]:mb-0 [&>*]:flex-1"><Panel title="Overall task completion"><Gauge value={percent} label={`${done.length} of ${tasks.length} tasks finished`} /></Panel></div>
        <div className="flex flex-col [&>*]:mb-0 [&>*]:flex-1"><Bars title="Tasks you finished" data={chart} empty="Nothing finished in this period yet." /></div>
      </ChartGrid>
      <ChartGrid>
        <div className="flex flex-col [&>*]:mb-0 [&>*]:flex-1"><Panel title="My projects" empty={projects.length ? undefined : "No milestone has been assigned to you yet."}>
          {projects.length > 0 && (
            <div className="max-h-80 overflow-y-auto pr-1">
              {projects.map((project) => {
                const mine = tasks.filter((t) => String(t.projectId) === String(project._id));
                const share = mine.length ? Math.round((mine.filter((t) => finished(t.status)).length / mine.length) * 100) : 0;
                return <div key={String(project._id)} className="mb-3 flex items-center gap-3 text-sm"><MiniRing value={share} /><span className="min-w-0 flex-1"><strong className="block truncate">{project.name}</strong><span className="text-muted">{mine.filter((t) => finished(t.status)).length} of {mine.length} tasks</span></span></div>;
              })}
            </div>
          )}
        </Panel></div>
        <div className="flex flex-col [&>*]:mb-0 [&>*]:flex-1"><Panel title="Due in the next 3 days" empty={soon.length ? undefined : "Nothing due in the next 3 days."}>{soon.length > 0 && <ul className="divide-y divide-line">{list(soon, "Soon", "brand")}</ul>}</Panel></div>
      </ChartGrid>
    </>
  );
}
