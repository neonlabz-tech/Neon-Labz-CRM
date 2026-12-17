import { Pencil, Trash2 } from "lucide-react";
import { TaskForm } from "@/components/projects/task-form";
import { TaskAddForm } from "@/components/projects/task-add-form";
import { AccessBar } from "@/components/projects/access-bar";
import { Badge } from "@/components/ui/badge";
import { EmptyState, PageHeader } from "@/components/ui/card";
import { ConfirmButton } from "@/components/ui/confirm";
import { DialogButton } from "@/components/ui/dialog-button";
import { DataTable } from "@/components/ui/data-table";
import { Pagination, SearchBar } from "@/components/ui/list-controls";
import { AddLink, Panel } from "@/components/ui/panel";
import { requireAction } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { hoursLabel, todayISO } from "@/lib/dates";
import { keepOwn, ownView } from "@/lib/own";
import { escapeRegex, pageOf, limitOf, skipOf, param, type SearchParams } from "@/lib/pagination";
import { scopedProjects, teamPeople, activeEmployees, isMarketingAccount, hiddenWorkFor, marketingUsernames, ownOnlyClientCodes, otherUsernames, visibleProjectFilter, withoutHiddenWork } from "@/lib/project-access";
import { canManageDepartment, projectRole, TASK_STATUS, type Department, type ProjectType } from "@/lib/projects";
import { richToHtml } from "@/lib/rich-text";
import { formatDay } from "@/lib/utils";
import { deleteTaskAction } from "@/server/task-actions";
import { Milestone } from "@/models/milestone";
import { Project } from "@/models/project";
import { Task } from "@/models/task";
import { User } from "@/models/user";

export const metadata = { title: "Tasks" };

const tone = (status: string) => (status === "done" ? "success" : status === "completed" || status === "waiting" ? "info" : status === "in-progress" ? "brand" : "warning");

/** Every task across the projects the person runs, in one list. Read-only: tasks are changed inside their project. */
export default async function TasksPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireAction("projects.manage");
  const sp = await searchParams;
  const own = ownView(user.role, sp);
  const pm = param(sp, "pm");
  const q = param(sp, "q");
  const status = param(sp, "status");
  const assigned = param(sp, "assigned");
  const page = pageOf(sp);
  const admin = user.role === "superadmin";
  const today = todayISO();

  await connectDb();
  const [projects, accounts, people, marketingSet, others, hidden] = await Promise.all([
    Project.find({ $and: [{ archived: false }, await visibleProjectFilter(user), ...(own ? [{ owner: user.username }] : []), ...(pm ? [(await scopedProjects(pm)), ...(own ? [] : [{ clientCode: { $nin: await ownOnlyClientCodes() } }])] : [])] }).select("code name type").lean(),
    admin && !own ? User.find({ role: { $in: ["pm", "marketing"] } }).select("username fullName").sort({ username: 1 }).lean() : [],
    activeEmployees(user.role),
    marketingUsernames(),
    user.role === "superadmin" ? otherUsernames() : Promise.resolve(new Set<string>()),
    // A Project Manager or Marketing head never sees the Other team's work.
    hiddenWorkFor(user.role),
  ]);
  // The Assigned filter lists the people of the part the signed-in person runs; the Super Admin sees everyone.
  const assignable = people
    .filter((e) => e.role === "employee" || admin || e.username === user.username)
    .filter((e) => admin || (user.role === "marketing" ? marketingSet.has(e.username) : !marketingSet.has(e.username)))
    .map((e) => ({ value: e.username, label: e.fullName ? `${e.fullName} (${e.username})` : e.username }));
  const byId = new Map(projects.map((p) => [String(p._id), p]));
  const rx = q ? new RegExp(escapeRegex(q), "i") : null;
  const matched = rx ? projects.filter((p) => rx.test(p.name) || rx.test(p.code)).map((p) => p._id) : [];
  const overdueOnly = status === "overdue";
  const scopePeople = admin && pm ? await teamPeople(pm) : null;
  const conditions: Record<string, unknown>[] = [
    { projectId: { $in: projects.map((p) => p._id) } },
    ...(user.role === "pm" || user.lead ? [{ department: "software" }] : user.role === "marketing" ? [{ department: "marketing" }] : []),
    ...(scopePeople ? [{ assigneeCode: { $in: scopePeople } }] : admin && pm ? [{ department: isMarketingAccount(pm) ? "marketing" : "software" }] : []),
    ...(hidden.people.length ? [{ assigneeCode: { $nin: hidden.people } }, { milestoneId: { $nin: hidden.milestones } }] : []),
    ...(assigned ? [{ assigneeCode: assigned }] : []),
    ...(status in TASK_STATUS ? [{ status }] : []),
    ...(overdueOnly ? [{ status: { $in: ["not-started", "in-progress"] }, dueDate: { $ne: "", $lt: today } }] : []),
    ...(rx ? [{ $or: [{ title: rx }, { code: rx }, { assigneeCode: rx }, { projectId: { $in: matched } }] }] : []),
  ];
  const filter = { $and: conditions };
  const [rows, total] = await Promise.all([
    Task.find(filter).select("code title projectId milestoneId assigneeCode startDate dueDate description department estimatedHours status priority taskType").sort({ dueDate: 1, createdAt: -1 }).skip(skipOf(page)).limit(limitOf(page)).lean(),
    Task.countDocuments(filter),
  ]);
  const milestones = await Milestone.find({ _id: { $in: [...new Set(rows.map((r) => r.milestoneId))] } }).select("title startDate dueDate").lean();
  const milestoneTitle = new Map(milestones.map((m) => [String(m._id), m.title]));
  const milestoneById = new Map(milestones.map((m) => [String(m._id), m]));
  // Edit and delete are for the people who run that part of the project: the Project Manager, Marketing head and Super Admin.
  const pool = (department: string) => people.filter((e) => e.role === "employee" || admin || e.username === user.username).filter((e) => others.has(e.username) || marketingSet.has(e.username) === (department === "marketing")).map((e) => ({ username: e.username, label: e.fullName ? `${e.fullName} (${e.username})` : e.username }));
  const keep = { ...keepOwn(own), ...(pm ? { pm } : {}) };

  // Add a task from here: pick the project, then the milestone and person. Only the parts the person runs are offered.
  const adding = param(sp, "new") === "1";
  const addForm = adding ? await (async () => {
    const list = await Project.find({ archived: false, ...(await visibleProjectFilter(user)) }).select("code name type").sort({ name: 1 }).limit(300).lean();
    const parts = (type: string) => (["software", "marketing"] as Department[]).filter((d) => canManageDepartment(projectRole(user), type as ProjectType, d));
    const manageable = list.filter((p) => parts(p.type).length > 0);
    const [ms, people, marketingSet, otherSet] = await Promise.all([
      Milestone.find({ projectId: { $in: manageable.map((p) => p._id) } }).select("projectId title department status assignees startDate dueDate").sort({ createdAt: 1 }).lean(),
      activeEmployees(user.role),
      marketingUsernames(),
      user.role === "superadmin" ? otherUsernames() : Promise.resolve(new Set<string>()),
    ]);
    const typeOf = new Map(manageable.map((p) => [String(p._id), p]));
    const milestones: Record<string, { id: string; title: string; department: "software" | "marketing"; finished: boolean; assignees: string[]; startDate: string; dueDate: string }[]> = {};
    for (const m of withoutHiddenWork(hidden, ms, []).milestones) {
      const project = typeOf.get(String(m.projectId));
      if (!project || !parts(project.type).includes(m.department as Department)) continue;
      (milestones[project.code] ??= []).push({ id: String(m._id), title: m.title, department: m.department as Department, finished: m.status === "done", assignees: m.assignees, startDate: m.startDate ?? "", dueDate: m.dueDate ?? "" });
    }
    const employees = people.filter((e) => e.role === "employee" || admin || e.username === user.username).map((e) => ({ username: e.username, label: e.fullName ? `${e.fullName} (${e.username})` : e.username, marketing: marketingSet.has(e.username), any: otherSet.has(e.username) }));
    return <TaskAddForm projects={manageable.map((p) => ({ code: p.code, name: p.name }))} milestones={milestones} employees={employees} />;
  })() : null;
  const base = `/tasks${new URLSearchParams(keep).toString() ? `?${new URLSearchParams(keep).toString()}` : ""}`;

  return (
    <>
      <PageHeader title="Tasks" subtitle="Every task across your projects. Open the project to change a task.">
        <AddLink href={`/tasks?${new URLSearchParams({ ...keep, new: "1" }).toString()}`}>Add task</AddLink>
      </PageHeader>
      {addForm && <Panel title="Add task" subtitle="Choose the project, then the milestone and person." closeHref={base}>{addForm}</Panel>}
      {admin && <AccessBar own={own} editable pm={pm} path="/tasks" accounts={accounts.map((a) => ({ username: a.username, label: a.fullName ? `${a.fullName} (${a.username})` : a.username }))} />}
      <SearchBar q={q} keep={keep} placeholder="Search by task, person or project" filters={[
        { name: "status", label: "All statuses", value: status, options: [...Object.entries(TASK_STATUS).map(([value, label]) => ({ value, label: label as string })), { value: "overdue", label: "Overdue" }] },
        { name: "assigned", label: "All assigned", value: assigned, options: assignable },
      ]} />
      {rows.length === 0 ? <EmptyState title="No tasks" text="Tasks are added inside each project's milestones." /> : (
        <DataTable
        compact
          rows={rows}
          rowKey={(r) => String(r._id)}
          columns={[
            { header: "Task ID", cell: (r) => <strong title={r.title}>{r.code}</strong> },
            { header: "Project ID", cell: (r) => <span title={byId.get(String(r.projectId))?.name}>{byId.get(String(r.projectId))?.code ?? "—"}</span> },
            { header: "Milestone", cell: (r) => <span className="block max-w-[9rem] truncate" title={milestoneTitle.get(String(r.milestoneId))}>{milestoneTitle.get(String(r.milestoneId)) ?? "—"}</span> },
            { header: "Assigned", cell: (r) => r.assigneeCode || "—" },
            { header: "Due", cell: (r) => <span>{formatDay(r.dueDate)}{r.dueDate && r.dueDate < today && (r.status === "not-started" || r.status === "in-progress") && <span className="ml-1"><Badge tone="danger">Overdue</Badge></span>}</span> },
            { header: "Hours", cell: (r) => (r.estimatedHours ? hoursLabel(r.estimatedHours) : "—") },
            { header: "Status", cell: (r) => <Badge tone={tone(r.status)}>{TASK_STATUS[r.status as keyof typeof TASK_STATUS]}</Badge> },
            {
              header: "Actions",
              cell: (r) => {
                const project = byId.get(String(r.projectId));
                const milestone = milestoneById.get(String(r.milestoneId));
                if (!project || !milestone || !canManageDepartment(projectRole(user), project.type as ProjectType, r.department as Department)) return "—";
                const view = { id: String(r._id), code: r.code, title: r.title, priority: r.priority, assigneeCode: r.assigneeCode, startDate: r.startDate ?? "", dueDate: r.dueDate ?? "", description: richToHtml(r.description ?? ""), status: r.status, estimatedHours: r.estimatedHours ?? 0, taskType: r.taskType ?? "" };
                return (
                  <span className="flex items-center gap-2">
                    <DialogButton label="Edit task" title="Edit task" subtitle={`${r.code} · ${r.title}`} icon={<Pencil className="h-4 w-4" />}>
                      <TaskForm projectCode={project.code} milestoneId={String(r.milestoneId)} task={view} employees={pool(r.department)} manager department={r.department} superAdmin={admin} minDate={milestone.startDate ?? ""} maxDate={milestone.dueDate ?? ""} />
                    </DialogButton>
                    <ConfirmButton icon={<Trash2 className="h-4 w-4" />} label="Delete" title={`Delete ${r.code}?`} text={`“${r.title}” will be removed. This cannot be undone.`} confirmLabel="Delete" run={deleteTaskAction.bind(null, project.code, String(r._id))} />
                  </span>
                );
              },
            },
          ]}
        />
      )}
      <Pagination page={page} total={total} query={{ q, status, assigned, ...keep }} />
    </>
  );
}
