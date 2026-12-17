import { unstable_cache } from "next/cache";
import { connectDb } from "@/lib/db";
import { visibleProjectFilter } from "@/lib/project-access";
import { Milestone } from "@/models/milestone";
import { Project } from "@/models/project";
import { Task } from "@/models/task";

/** The projects on a person's "My projects" page. The sidebar badge counts only these, so it always matches the cards. */
export async function myProjectsFor(user: { role: string; username: string }) {
  // An employee sees the projects they are on. A Project Manager or Marketing head sees only the projects where work was given to them,
  // not every project they manage (those are under Projects).
  const mine = user.role === "employee" ? {} : await (async () => {
    const [viaMilestone, viaTask] = await Promise.all([Milestone.distinct("projectId", { assignees: user.username }), Task.distinct("projectId", { assigneeCode: user.username })]);
    return { archived: false, $or: [{ assignees: user.username }, { marketingAssignees: user.username }, { _id: { $in: [...viaMilestone, ...viaTask] } }] };
  })();
  const allProjects = await Project.find({ $and: [await visibleProjectFilter({ role: user.role as never, username: user.username }), mine] }).select("code name clientName clientCode dueDate").sort({ createdAt: -1 }).limit(50).lean();
  // An employee no longer sees a project where all their own tasks are finished. A milestone they are named on only counts as open work while it has no tasks yet.
  // A project they are on with no work of theirs yet still shows, so they can add tasks.
  let projects = allProjects;
  if (user.role === "employee" && allProjects.length) {
    const ids = allProjects.map((p) => p._id);
    const [myTasks, myMilestones, milestonesWithTasks] = await Promise.all([
      Task.find({ projectId: { $in: ids }, assigneeCode: user.username }).select("projectId status").lean(),
      Milestone.find({ projectId: { $in: ids }, assignees: user.username }).select("projectId status").lean(),
      Task.distinct("milestoneId", { projectId: { $in: ids } }),
    ]);
    const hasTasks = new Set(milestonesWithTasks.map(String));
    const withWork = new Set([...myTasks, ...myMilestones].map((w) => String(w.projectId)));
    const withOpenWork = new Set([
      ...myTasks.filter((t) => t.status !== "done").map((t) => String(t.projectId)),
      ...myMilestones.filter((m) => m.status !== "done" && !hasTasks.has(String(m._id))).map((m) => String(m.projectId)),
    ]);
    projects = allProjects.filter((p) => !withWork.has(String(p._id)) || withOpenWork.has(String(p._id)));
  }
  return projects;
}

/**
 * The tasks this person still has to do on each project (assigned to them and not done), keyed by project link (`/projects/<code>`).
 * Counted straight from the tasks, so it is always their own real number.
 */
export async function newWorkByProject(username: string): Promise<Map<string, number>> {
  await connectDb();
  const rows = await Task.aggregate<{ _id: unknown; n: number }>([{ $match: { assigneeCode: username, status: { $ne: "done" } } }, { $group: { _id: "$projectId", n: { $sum: 1 } } }]);
  const counts = new Map<string, number>();
  if (!rows.length) return counts;
  const projects = await Project.find({ _id: { $in: rows.map((r) => r._id) } }).select("code").lean();
  const codeOf = new Map(projects.map((p) => [String(p._id), p.code]));
  for (const r of rows) {
    const code = codeOf.get(String(r._id));
    if (code) counts.set(`/projects/${code}`, r.n);
  }
  return counts;
}

/** The sidebar badge: the person's open tasks on the projects shown in "My projects" (the same numbers the cards show). */
export async function unseenProjectUpdates(user: { role: string; username: string }) {
  const counts = await newWorkByProject(user.username);
  if (!counts.size) return 0;
  // The sidebar runs on every page, so the list of project codes is kept for a minute instead of being worked out each time.
  const codes = await unstable_cache(async () => (await myProjectsFor(user)).map((p) => p.code), ["my-project-codes", user.role, user.username], { revalidate: 60 })();
  const shown = new Set(codes.map((c) => `/projects/${c}`));
  let total = 0;
  for (const [link, n] of counts) if (shown.has(link)) total += n;
  return total;
}
