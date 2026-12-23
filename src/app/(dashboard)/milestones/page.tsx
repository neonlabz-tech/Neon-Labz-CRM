import { Pencil, Plus } from "lucide-react";
import { MilestoneDelete } from "@/components/projects/milestone-delete";
import { MilestoneForm } from "@/components/projects/milestone-form";
import { AccessBar } from "@/components/projects/access-bar";
import { MilestoneAddForm } from "@/components/projects/milestone-add-form";
import { BoardDialog, BoardTrigger } from "@/components/projects/board-dialog";
import { MilestonesBoard } from "@/components/projects/milestones-board";
import { DialogButton } from "@/components/ui/dialog-button";
import { Badge } from "@/components/ui/badge";
import { EmptyState, PageHeader } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { Pagination, SearchBar } from "@/components/ui/list-controls";
import { requireAction } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { connectDb } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { keepOwn, ownView } from "@/lib/own";
import { escapeRegex, pageOf, limitOf, skipOf, param, type SearchParams } from "@/lib/pagination";
import { scopedProjects, teamPeople, activeEmployees, isMarketingAccount, hiddenWorkFor, marketingUsernames, ownOnlyClientCodes, otherUsernames, visibleProjectFilter, withoutHiddenWork } from "@/lib/project-access";
import { canManageDepartment, partOf, projectRole, MILESTONE_STATUS, type Department, type ProjectType } from "@/lib/projects";
import { formatDay } from "@/lib/utils";
import { Milestone } from "@/models/milestone";
import { Project } from "@/models/project";
import { Task } from "@/models/task";
import { User } from "@/models/user";

export const metadata = { title: "Milestones" };

const tone = (status: string) => (status === "done" ? "success" : status === "at-risk" ? "danger" : status === "in-progress" ? "info" : "warning");

export default async function MilestonesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireAction("projects.view");
  const sp = await searchParams;
  const own = ownView(user.role, sp);
  const pm = param(sp, "pm");
  const q = param(sp, "q");
  const status = param(sp, "status");
  const assigned = param(sp, "assigned");
  const page = pageOf(sp);
  const admin = user.role === "superadmin";

  await connectDb();
  const [projects, accounts, hidden] = await Promise.all([
    Project.find({ $and: [{ archived: false }, await visibleProjectFilter(user), ...(own ? [{ owner: user.username }] : []), ...(pm ? [(await scopedProjects(pm)), ...(own ? [] : [{ clientCode: { $nin: await ownOnlyClientCodes() } }])] : [])] }).select("code name clientName type status startDate dueDate description").lean(),
    admin && !own ? User.find({ role: { $in: ["pm", "marketing"] } }).select("username fullName").sort({ username: 1 }).lean() : [],
    // A Project Manager or Marketing head never sees the Other team's work.
    hiddenWorkFor(user.role),
  ]);
  const byId = new Map(projects.map((p) => [String(p._id), p]));
  const rx = q ? new RegExp(escapeRegex(q), "i") : null;
  const matchedProjects = rx ? projects.filter((p) => rx.test(p.name) || rx.test(p.code)).map((p) => p._id) : [];
  const scopePeople = admin && pm ? await teamPeople(pm) : null;
  const conditions: Record<string, unknown>[] = [
    { projectId: { $in: projects.map((p) => p._id) } },
    // On a project that has both parts, a Project Manager sees the software milestones and Marketing sees the marketing ones.
    ...(user.role === "pm" || user.role === "marketing" || user.lead ? [{ department: partOf(user) }] : []),
    // The Super Admin looking at one account sees that account's part of each project.
    ...(scopePeople ? [{ assignees: { $in: scopePeople } }] : admin && pm ? [{ department: isMarketingAccount(pm) ? "marketing" : "software" }] : []),
    ...(hidden.milestones.length ? [{ _id: { $nin: hidden.milestones } }] : []),
    ...(status in MILESTONE_STATUS ? [{ status }] : []),
    ...(assigned ? [{ assignees: assigned }] : []),
    ...(rx ? [{ $or: [{ title: rx }, { projectId: { $in: matchedProjects } }] }] : []),
  ];
  const filter = { $and: conditions };
  const [rawRows, total] = await Promise.all([
    Milestone.find(filter).sort({ createdAt: -1 }).skip(skipOf(page)).limit(limitOf(page)).lean(),
    Milestone.countDocuments(filter),
  ]);
  // A milestone shared with the Other team keeps its other people; the Other team's names are taken off.
  const rows = withoutHiddenWork(hidden, rawRows, []).milestones;
  // The window behind a project name shows that project's own milestones and tasks, for the part the person runs.
  const shownIds = [...new Set(rows.map((r) => String(r.projectId)))].flatMap((id) => { const project = byId.get(id); return project ? [project._id] : []; });
  const [rawProjectMilestones, rawProjectTasks, people, marketingSet, others] = await Promise.all([
    Milestone.find({ projectId: { $in: shownIds } }).select("projectId title department status assignees startDate dueDate").sort({ createdAt: 1 }).lean(),
    Task.find({ projectId: { $in: shownIds } }).select("projectId milestoneId code title status priority assigneeCode startDate dueDate description department taskType").sort({ createdAt: 1 }).lean(),
    activeEmployees(user.role, true),
    marketingUsernames(),
    user.role === "superadmin" ? otherUsernames() : Promise.resolve(new Set<string>()),
  ]);
  const { milestones: projectMilestones, tasks: projectTasks } = withoutHiddenWork(hidden, rawProjectMilestones, rawProjectTasks);
  const partsOf = (type: ProjectType): Department[] => (["software", "marketing"] as Department[]).filter((d) => admin || canManageDepartment(projectRole(user), type, d));
  // Employees, plus the Project Managers and Marketing heads: the Super Admin sees all of them; a PM or MD sees the employees and themselves.
  const employees = people.filter((e) => e.role === "employee" || admin || e.username === user.username).map((e) => ({ username: e.username, label: e.fullName ? `${e.fullName} (${e.username})` : e.username }));
  const software = employees.filter((e) => !marketingSet.has(e.username) || others.has(e.username));
  const marketing = employees.filter((e) => marketingSet.has(e.username) || others.has(e.username));
  const mixed = employees.map((e) => ({ ...e, label: `${e.label} · ${others.has(e.username) ? "Other" : marketingSet.has(e.username) ? "Marketing" : "Software"}` }));
  // Clicking a project or a milestone opens that project's task board: drag a task to a new column to change its status.
  // The board is built once for each project on the page; every cell that names the project opens that one window.
  const boardWindow = (project: (typeof projects)[number]) => {
    const type = project.type as ProjectType;
    const parts = partsOf(type);
    const lanes = (["software", "marketing"] as Department[]).filter((d) => canManageDepartment(projectRole(user), type, d));
    return (
      <BoardDialog key={project.code} code={project.code} title={project.name} subtitle={`${project.code} · ${project.clientName} · ${type}`}>
        <MilestonesBoard
          projectCode={project.code}
          projectStart={project.startDate}
          projectDue={project.dueDate}
          type={type}
          role={projectRole(user)}
          username={user.username}
          lanes={lanes}
          milestones={projectMilestones.filter((m) => String(m.projectId) === String(project._id) && parts.includes(m.department as Department))}
          tasks={projectTasks.filter((t) => String(t.projectId) === String(project._id))}
          software={software}
          marketing={marketing}
          mixed={lanes.length > 1 ? mixed : lanes[0] === "marketing" ? marketing : software}
        />
      </BoardDialog>
    );
  };
  const boardDialog = (project: (typeof projects)[number], trigger: React.ReactNode, milestone?: string) => <BoardTrigger code={project.code} milestone={milestone}>{trigger}</BoardTrigger>;
  // The Assigned filter lists the people of the part the signed-in person runs; the Super Admin sees everyone.
  const assignable = employees.filter((e) => admin || (partOf(user) === "marketing" ? marketingSet.has(e.username) : !marketingSet.has(e.username)));
  const keep = { ...keepOwn(own), ...(pm ? { pm } : {}) };
  // Add a milestone from here. The Super Admin chooses which team it goes to; a project manager or marketing head adds to their own part.
  const canAdd = can(user.role, "projects.manage", user.hr, user.lead);
  // The form is already on the page when it loads (a small list of projects), so the button opens it at once instead of loading the page again.
  const found = canAdd ? await Project.find({ archived: false, ...(await visibleProjectFilter(user)) }).select("code name type startDate dueDate").sort({ name: 1 }).limit(300).lean() : [];
  // Only the projects this person may plan in their own part (a Tech lead is not offered a Marketing project, which the save would refuse).
  const addable = admin ? found : found.filter((p) => canManageDepartment(projectRole(user), p.type as ProjectType, partOf(user)));

  return (
    <>
      <PageHeader title="Milestones" subtitle="Every milestone across your projects. Click a project or milestone to see its tasks and drag them between statuses.">
        {canAdd && (
          <DialogButton large variant="primary" label="Add milestone" title="Add milestone" subtitle={admin ? "Choose the project and who it goes to." : "Choose the project."} headerIcon={<Plus className="h-5 w-5" />} text="Add milestone">
            <MilestoneAddForm projects={addable.map((p) => ({ code: p.code, name: p.name, type: p.type as ProjectType, startDate: p.startDate ?? "", dueDate: p.dueDate ?? "" }))} employees={admin ? mixed : partOf(user) === "marketing" ? marketing : software} admin={admin} department={partOf(user)} today={todayISO()} />
          </DialogButton>
        )}
      </PageHeader>
      {admin && <AccessBar own={own} editable pm={pm} path="/milestones" accounts={accounts.map((a) => ({ username: a.username, label: a.fullName ? `${a.fullName} (${a.username})` : a.username }))} />}
      <SearchBar q={q} keep={keep} placeholder="Search by milestone or project" filters={[
        { name: "status", label: "All statuses", value: status, options: Object.entries(MILESTONE_STATUS).map(([value, label]) => ({ value, label })) },
        { name: "assigned", label: "All assigned", value: assigned, options: assignable.map((e) => ({ value: e.username, label: e.label })) },
      ]} />
      {rows.length === 0 ? <EmptyState title="No milestones yet" text={canAdd ? "Use Add milestone to create one." : "Milestones are added inside each project."} /> : (
        <DataTable
          rows={rows}
          rowKey={(r) => String(r._id)}
          columns={[
            { header: "Project ID", cell: (r) => { const project = byId.get(String(r.projectId)); return project ? boardDialog(project, project.code) : "Project removed"; } },
            { header: "Milestone", cell: (r) => { const project = byId.get(String(r.projectId)); return project ? boardDialog(project, r.title, String(r._id)) : r.title; } },
            { header: "Part", cell: (r) => <span className="capitalize">{r.department}</span> },
            { header: "Start", cell: (r) => formatDay(r.startDate) },
            { header: "Due", cell: (r) => formatDay(r.dueDate) },
            { header: "Assigned", cell: (r) => (r.assignees.length ? r.assignees.join(", ") : "—") },
            { header: "Status", cell: (r) => <Badge tone={tone(r.status)}>{MILESTONE_STATUS[r.status as keyof typeof MILESTONE_STATUS]}</Badge> },
            {
              header: "Actions",
              cell: (r) => {
                const project = byId.get(String(r.projectId));
                if (!project || !canManageDepartment(projectRole(user), project.type as ProjectType, r.department as Department)) return "—";
                const lanes = (["software", "marketing"] as Department[]).filter((d) => canManageDepartment(projectRole(user), project.type as ProjectType, d));
                return (
                  <span className="flex items-center gap-2">
                    <DialogButton label="Edit milestone" title="Edit milestone" subtitle={`${project.code} · ${r.title}`} icon={<Pencil className="h-4 w-4" />}>
                      <MilestoneForm admin={admin} projectCode={project.code} type={project.type as ProjectType} allowed={lanes} employees={r.department === "marketing" ? marketing : software} milestone={{ id: String(r._id), title: r.title, startDate: r.startDate ?? "", dueDate: r.dueDate ?? "", department: r.department as Department, assignees: r.assignees }} minDate={project.startDate ?? ""} maxDate={project.dueDate ?? ""} />
                    </DialogButton>
                    <MilestoneDelete code={project.code} id={String(r._id)} title={r.title} />
                  </span>
                );
              },
            },
          ]}
        />
      )}
      {[...new Set(rows.map((r) => String(r.projectId)))].map((id) => { const project = byId.get(id); return project ? boardWindow(project) : null; })}
      <Pagination page={page} total={total} query={{ q, status, assigned, ...keep }} />
    </>
  );
}
