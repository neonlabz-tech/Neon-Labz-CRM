import Link from "next/link";
import { AutoRefresh } from "@/components/auto-refresh";
import { Card, ColorCard, PageHeader } from "@/components/ui/card";
import { SearchBar } from "@/components/ui/list-controls";
import { Badge } from "@/components/ui/badge";
import { requireAction } from "@/lib/auth";
import { todayISO } from "@/lib/dates";
import { connectDb } from "@/lib/db";
import { activeEmployees, employeeOnMilestone, hiddenWorkFor, historyProjectIds, marketingUsernames, otherUsernames, visibleProjectFilter, withoutHiddenWork } from "@/lib/project-access";
import { BoardDialog, BoardTrigger } from "@/components/projects/board-dialog";
import { MilestonesBoard } from "@/components/projects/milestones-board";
import { Milestone } from "@/models/milestone";
import { escapeRegex, param, type SearchParams } from "@/lib/pagination";
import { canManageDepartment, PRIORITY, TASK_STATUS, type Department, type ProjectType } from "@/lib/projects";
import { Project } from "@/models/project";
import { Task } from "@/models/task";
import { CompanyItem } from "@/models/company-item";
import { ensureCompanyMigrated } from "@/lib/company-migrate";
import { AlertTriangle, CheckCircle2, Clock, ListTodo, Sparkles, Trophy } from "lucide-react";

export const metadata = { title: "My projects & tasks" };

export default async function MyWorkPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireAction("tasks.work");
  const sp = await searchParams;
  const q = param(sp, "q");
  const projectFilter = param(sp, "project");
  const statusFilter = param(sp, "status");
  const priorityFilter = param(sp, "priority");
  // A custom due-date range: either end can be left empty.
  const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);
  const from = isDay(param(sp, "from")) ? param(sp, "from") : "";
  const to = isDay(param(sp, "to")) ? param(sp, "to") : "";
  await connectDb();
  // Tasks of projects in History stay out of the lists and the counts.
  const inHistory = { projectId: { $nin: await historyProjectIds() } };
  // An employee sees the projects they are on. A Project Manager or Marketing head sees only the projects where work was given to them,
  // not every project they manage (those are under Projects).
  const mine = user.role === "employee" ? {} : await (async () => {
    const [viaMilestone, viaTask] = await Promise.all([Milestone.distinct("projectId", { assignees: user.username }), Task.distinct("projectId", { assigneeCode: user.username })]);
    return { archived: false, $or: [{ assignees: user.username }, { marketingAssignees: user.username }, { _id: { $in: [...viaMilestone, ...viaTask] } }] };
  })();
  const [projects, tasks, totals, overdue] = await Promise.all([
    Project.find({ $and: [await visibleProjectFilter({ role: user.role, username: user.username }), mine] }).select("code name clientName dueDate type startDate assignees marketingAssignees").sort({ createdAt: -1 }).limit(50).lean(),
    Task.find({
      assigneeCode: user.username,
      ...inHistory,
      ...(q && { $or: [{ title: { $regex: escapeRegex(q), $options: "i" } }, { code: { $regex: escapeRegex(q), $options: "i" } }] }),
      ...(statusFilter in TASK_STATUS && { status: statusFilter }),
      // "Overdue" is not a status: it is a task still open whose due date has passed.
      ...(statusFilter === "overdue" && { status: { $in: ["not-started", "in-progress"] }, dueDate: { $ne: "", $lt: todayISO() } }),
      ...(priorityFilter in PRIORITY && { priority: priorityFilter }),
      ...((from || to) && { $and: [{ dueDate: { ...(from && { $gte: from }), ...(to && { $lte: to }) } }] }),
    }).select("code title status dueDate priority projectId milestoneId").sort({ createdAt: -1 }).limit(200).lean(),
    Task.aggregate<{ _id: string; n: number }>([{ $match: { assigneeCode: user.username, ...inHistory } }, { $group: { _id: "$status", n: { $sum: 1 } } }]),
    // Not finished and past the due date.
    Task.countDocuments({ assigneeCode: user.username, ...inHistory, status: { $in: ["not-started", "in-progress"] }, dueDate: { $ne: "", $lt: todayISO() } }),
  ]);
  // Company tasks the person took, shown with their projects' tasks.
  await ensureCompanyMigrated();
  const companyRows = await CompanyItem.find({ "takers.username": user.username }).select("title dueDate group takers").sort({ createdAt: -1 }).limit(100).lean();
  const company = companyRows.flatMap((c) => c.takers.filter((t) => t.username === user.username).map((t) => ({ id: String(c._id), title: c.title, dueDate: c.dueDate ?? "", group: c.group ?? "", status: t.status })));
  const shown = projectFilter ? tasks.filter((t) => String(t.projectId) === projectFilter) : tasks;
  const count = (status: string) => totals.find((t) => t._id === status)?.n ?? 0;
  const today = todayISO();
  const byProject = new Map(projects.map((p) => [String(p._id), p]));

  // "Open" on a task opens its project's board in a window over this page, showing only that task's milestone.
  const boardProjects = [...new Set(shown.map((t) => String(t.projectId)))].flatMap((id) => { const p = byProject.get(id); return p ? [p] : []; });
  const [hidden, rawBoardMilestones, rawBoardTasks, people, marketingSet, others] = await Promise.all([
    hiddenWorkFor(user.role),
    Milestone.find({ projectId: { $in: boardProjects.map((p) => p._id) } }).select("projectId title department status assignees startDate dueDate").sort({ createdAt: 1 }).lean(),
    Task.find({ projectId: { $in: boardProjects.map((p) => p._id) } }).select("projectId milestoneId code title status priority assigneeCode startDate dueDate description estimatedHours taskType").sort({ createdAt: -1 }).lean(),
    activeEmployees(user.role),
    marketingUsernames(),
    user.role === "superadmin" ? otherUsernames() : Promise.resolve(new Set<string>()),
  ]);
  const { milestones: boardMilestones, tasks: boardTasks } = withoutHiddenWork(hidden, rawBoardMilestones, rawBoardTasks);
  const employees = people.filter((p) => p.role === "employee" || user.role === "superadmin" || p.username === user.username).map((p) => ({ username: p.username, label: p.fullName ? `${p.fullName} (${p.username})` : p.username }));
  const software = employees.filter((e) => !marketingSet.has(e.username) || others.has(e.username));
  const marketing = employees.filter((e) => marketingSet.has(e.username) || others.has(e.username));
  const mixed = employees.map((e) => ({ ...e, label: `${e.label} · ${others.has(e.username) ? "Other" : marketingSet.has(e.username) ? "Marketing" : "Software"}` }));

  return (
    <>
      <AutoRefresh />
      <PageHeader title="My Tasks" subtitle="Your tasks. Open a project to add tasks and move them along." />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* One colour each: indigo, teal, pink, lime. */}
        <ColorCard tone={0} colors="border border-[#a5a8f5] bg-[#f5f4ff] text-[#6366f1]" label="To Do" value={count("not-started")} icon={<ListTodo className="h-5 w-5" />} />
        <ColorCard tone={1} colors="border border-[#6fd3cb] bg-[#eefaf9] text-[#14a39a]" label="In Progress" value={count("in-progress")} icon={<Clock className="h-5 w-5" />} />
        <ColorCard tone={2} colors="border border-[#f2a0c4] bg-[#fef3f8] text-[#e0558f]" label="Open & past due" value={overdue} icon={<AlertTriangle className="h-5 w-5" />} />
        <ColorCard tone={3} colors="border border-[#b5d66e] bg-[#f7fbea] text-[#6b9a1d]" label="Completed or Done" value={count("completed") + count("waiting") + count("done")} icon={<CheckCircle2 className="h-5 w-5" />} />
      </div>

      {company.length > 0 && (
        <>
          <h2 className="mb-3 text-lg font-bold">My company tasks</h2>
          <ul className="mb-8 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white">
            {company.map((c) => c.status === "done" ? (
              // Finished and approved: a thank-you highlight.
              <li key={c.id} className="relative flex flex-wrap items-center justify-between gap-3 border-l-4 border-[#10b981] bg-gradient-to-r from-[#dcf5e9] via-[#f0fbf6] to-white px-4 py-4 text-sm">
                <div className="flex items-center gap-3">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white text-[#d99a06] shadow-sm ring-1 ring-[#f3e2a6]"><Trophy className="h-5 w-5" /></span>
                  <div>
                    <p className="font-bold text-[#0b5d42]">{c.title}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-1 text-xs font-medium text-[#0b7a55]">
                      <Sparkles className="h-3.5 w-3.5" />Thank you for taking this on. Great work, you earned 2 points!
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted">Company task{c.group ? ` · ${c.group}` : ""}{c.dueDate ? ` · due ${c.dueDate}` : ""}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-[#fdf3cf] px-2.5 py-1 text-xs font-bold text-[#9a6a07] ring-1 ring-[#f3e2a6]">+2 points</span>
                  <Badge tone="success">Done</Badge>
                  <Link prefetch={false} href="/company-tasks" className="font-semibold text-brand-700 hover:underline">Open</Link>
                </div>
              </li>
            ) : (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <div>
                  <p className="font-semibold">{c.title}</p>
                  <p className="text-xs text-muted">Company task{c.group ? ` · ${c.group}` : ""}{c.dueDate ? ` · due ${c.dueDate}` : ""}</p>
                </div>
                <div className="flex items-center gap-2">
                  {c.dueDate && c.dueDate < today && c.status === "taken" && <Badge tone="danger">Late</Badge>}
                  <Badge tone={c.status === "completed" ? "brand" : "info"}>{c.status === "completed" ? "Ready for review" : "Taken"}</Badge>
                  <Link prefetch={false} href="/company-tasks" className="font-semibold text-brand-700 hover:underline">Open</Link>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      <h2 className="mb-3 text-lg font-bold">My tasks</h2>
      <SearchBar q={q} placeholder="Search by title or task ID…" range={{ from, to }} rangeLabel="Custom" filters={[
        { name: "project", label: "All projects", value: projectFilter, options: projects.map((p) => ({ value: String(p._id), label: p.name })) },
        { name: "status", label: "All statuses", value: statusFilter, options: [...Object.entries(TASK_STATUS).filter(([value]) => value !== "waiting" || user.role === "marketing" || count("waiting") > 0).map(([value, label]) => ({ value, label: label as string })), { value: "overdue", label: "Overdue" }] },
        { name: "priority", label: "All priorities", value: priorityFilter, options: Object.entries(PRIORITY).map(([value, label]) => ({ value, label })) },
      ]} />
      {shown.length === 0 ? <Card><p className="text-sm text-muted">No tasks match these filters.</p></Card> : (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white">
          {shown.map((t) => {
            const project = byProject.get(String(t.projectId));
            const late = t.dueDate && t.dueDate < today && t.status !== "completed" && t.status !== "waiting" && t.status !== "done";
            return (
              <li key={t.code} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <div>
                  <p className="font-semibold">{t.title}</p>
                  <p className="text-xs text-muted">{t.code}{project ? ` · ${project.name}` : ""}{t.dueDate ? ` · due ${t.dueDate}` : ""}</p>
                </div>
                <div className="flex items-center gap-2">
                  {late && <Badge tone="danger">Late</Badge>}
                  <Badge tone={t.status === "done" ? "success" : t.status === "in-progress" ? "info" : "brand"}>{TASK_STATUS[t.status as keyof typeof TASK_STATUS]}</Badge>
                  {project && <BoardTrigger code={project.code} milestone={String(t.milestoneId)}>Open</BoardTrigger>}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {boardProjects.map((p) => {
        const type = p.type as ProjectType;
        const lanes = (["software", "marketing"] as Department[]).filter((d) => canManageDepartment(user.role, type, d));
        return (
          <BoardDialog key={p.code} code={p.code} title={p.name} subtitle={`${p.code} · ${p.clientName} · ${type}`}>
            <MilestonesBoard
              projectCode={p.code}
              projectStart={p.startDate}
              projectDue={p.dueDate}
              type={type}
              role={user.role}
              username={user.username}
              lanes={lanes}
              milestones={boardMilestones.filter((m) => String(m.projectId) === String(p._id) && employeeOnMilestone(user.username, { assignees: m.assignees, department: m.department as Department }, p))}
              tasks={boardTasks.filter((t) => String(t.projectId) === String(p._id))}
              software={software}
              marketing={marketing}
              mixed={lanes.length > 1 ? mixed : lanes[0] === "marketing" ? marketing : software}
            />
          </BoardDialog>
        );
      })}
    </>
  );
}
