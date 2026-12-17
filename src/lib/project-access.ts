import "server-only";
import mongoose, { isValidObjectId } from "mongoose";
import { connectDb } from "./db";
import { nextMilestoneStatus, statusFor, visibleStatus, type MilestoneStatus, type TaskStatus } from "./projects";
import { TEAM_LEADS, USERNAME_PATTERN, type Role } from "./permissions";
import { Client } from "@/models/client";
import { Department, Employee } from "@/models/hrms";
import { Milestone } from "@/models/milestone";
import { Project } from "@/models/project";
import { SpecialClient } from "@/models/special";
import { Task } from "@/models/task";
import { User } from "@/models/user";
import type { SessionUser } from "@/types";

/** True for a well-formed record id, so a bad id from a form or a link is rejected before it reaches the database. */
export function isId(value: unknown): value is string {
  return typeof value === "string" && isValidObjectId(value);
}

/** Codes of the projects that are in History. Their sprints, milestones, issues and reports stay out of the lists until the project is moved back to active. */
export async function historyProjectCodes(): Promise<string[]> {
  await connectDb();
  return Project.distinct("code", { archived: true });
}

/** Record ids of the projects in History, for hiding their tasks from the lists. */
export async function historyProjectIds(): Promise<mongoose.Types.ObjectId[]> {
  await connectDb();
  return (await Project.distinct("_id", { archived: true })) as mongoose.Types.ObjectId[];
}

/** Client codes whose projects are all in History (the client has at least one project and none is active). Marketing documents of these clients stay out of the lists until a project is moved back to active. */
export async function historyClientCodes(): Promise<string[]> {
  await connectDb();
  const rows = await Project.aggregate<{ _id: string }>([
    { $group: { _id: "$clientCode", active: { $max: { $cond: [{ $ne: ["$archived", true] }, 1, 0] } } } },
    { $match: { active: 0 } },
  ]);
  return rows.map((r) => r._id).filter(Boolean);
}

/** Which projects a person may see. Employees only see work they are assigned to. */
export async function ownOnlyClientCodes(): Promise<string[]> {
  await connectDb();
  return Client.distinct("code", { ownOnly: true });
}

export async function visibleProjectFilter(user: Pick<SessionUser, "role" | "username">): Promise<Record<string, unknown>> {
  switch (user.role) {
    case "superadmin":
      return {};
    // A client the Super Admin keeps for themselves (Goes to = Own) has projects only the Super Admin sees.
    case "pm":
      return { type: { $in: ["software", "both"] }, clientCode: { $nin: await ownOnlyClientCodes() } };
    case "marketing":
      return { type: { $in: ["marketing", "both"] }, clientCode: { $nin: await ownOnlyClientCodes() } };
    case "employee": {
      await connectDb();
      const viaMilestone = await Milestone.distinct("projectId", { assignees: user.username });
      // The Other team also sees the projects of the special clients the Super Admin sent to them.
      const isOther = (await otherUsernames()).has(user.username);
      const isLead = (await teamLeadUsernames()).includes(user.username);
      const viaSpecial = isOther || isLead
        ? await SpecialClient.distinct("clientCode", { sentTo: { $in: [...(isOther ? ["other", `fl:${user.username}`] : []), ...(isLead ? ["lead"] : [])] }, clientCode: { $ne: "" } })
        : [];
      return { archived: false, $or: [{ assignees: user.username }, { marketingAssignees: user.username }, { _id: { $in: viaMilestone } }, ...(viaSpecial.length ? [{ clientCode: { $in: viaSpecial } }] : [])] };
    }
    default:
      return { _id: null };
  }
}

/**
 * What the Super Admin sees when picking one account: that account's own projects, plus (for a Marketing account) every project that has a
 * marketing part, because Marketing works on those even when the Project Manager started them.
 */
export function accountFilter(account: string): Record<string, unknown> {
  // The whole PM or MD team: every project that has that team's part.
  if (account === "PM") return { type: { $in: ["software", "both"] } };
  if (account === "MD") return { type: { $in: ["marketing", "both"] } };
  return account.startsWith("MD_") ? { $or: [{ owner: account }, { type: "both" }] } : { owner: account };
}

/** Address values of the Super Admin's people views: pm=OTHER (all freelancers) or pm=OTHER_EMP_008 (one), pm=LEAD, pm=HR (all HR logins) or pm=HR_001 (one). */
export const OTHER_ACCOUNT = "OTHER";
export const LEAD_ACCOUNT = "LEAD";
export const HR_ACCOUNT = "HR";

/** Every team lead: the built-in ones (TEAM_LEADS) and the employees the Super Admin marked as a team lead in People & logins. */
export async function teamLeadUsernames(): Promise<string[]> {
  await connectDb();
  const marked = await User.find({ role: "employee", teamLead: true, active: true }).select("username").lean();
  return [...new Set([...TEAM_LEADS, ...marked.map((u) => u.username)])];
}

/** The logins a people view covers, or null when the address is a normal team or account (PM, MD, PM_001...). */
export async function teamPeople(pm: string): Promise<string[] | null> {
  await connectDb();
  if (pm === LEAD_ACCOUNT) return teamLeadUsernames();
  if (pm === OTHER_ACCOUNT) return [...(await otherUsernames())];
  if (pm.startsWith(`${OTHER_ACCOUNT}_`)) {
    const who = pm.slice(OTHER_ACCOUNT.length + 1);
    return (await otherUsernames()).has(who) ? [who] : [];
  }
  if (pm === HR_ACCOUNT) return (await User.find({ username: /^HR_\d{3}$/ }).select("username").lean()).map((u) => u.username);
  if (/^HR_\d{3}$/.test(pm)) return [pm];
  return null;
}

/**
 * The projects the Super Admin sees for one address: a people view (freelancers, team lead, HR) shows the projects those people have a milestone,
 * a task or an assignment in (the whole Other team and the team lead also get the clients sent to them); anything else is a team or an account.
 */
export async function scopedProjects(pm: string): Promise<Record<string, unknown>> {
  const people = await teamPeople(pm);
  if (!people) return accountFilter(pm);
  // Clients sent to the whole Other team or to chosen freelancers ("fl:EMP_008"), or to the team lead.
  const sentFilter: Record<string, unknown> | null = pm === LEAD_ACCOUNT ? { sentTo: "lead" }
    : pm === OTHER_ACCOUNT ? { $or: [{ sentTo: "other" }, { sentTo: /^fl:/ }] }
    : pm.startsWith(`${OTHER_ACCOUNT}_`) && people[0] ? { sentTo: `fl:${people[0]}` } : null;
  const [viaMilestone, viaTask, viaSpecial] = await Promise.all([
    Milestone.distinct("projectId", { assignees: { $in: people } }),
    Task.distinct("projectId", { assigneeCode: { $in: people } }),
    sentFilter ? SpecialClient.distinct("clientCode", { ...sentFilter, clientCode: { $ne: "" } }) : Promise.resolve([] as string[]),
  ]);
  return { $or: [{ _id: { $in: [...viaMilestone, ...viaTask] } }, { assignees: { $in: people } }, ...(viaSpecial.length ? [{ clientCode: { $in: viaSpecial } }] : [])] };
}

/** The people the "one person" picker offers inside the Other team (FL) or HR view. */
export async function peopleAccounts(team: "OTHER" | "HR"): Promise<{ username: string; label: string }[]> {
  const names = (await teamPeople(team)) ?? [];
  const rows = await User.find({ username: { $in: names } }).select("username fullName").sort({ username: 1 }).lean();
  return rows.map((r) => ({ username: team === "HR" ? r.username : `${OTHER_ACCOUNT}_${r.username}`, label: r.fullName ? `${r.fullName} (${r.username})` : r.username }));
}

/** True for the whole Marketing team ("MD") or one Marketing account ("MD_001"). */
export function isMarketingAccount(account: string): boolean {
  return account === "MD" || account.startsWith("MD_");
}

export async function findProject(user: Pick<SessionUser, "role" | "username">, code: string) {
  await connectDb();
  return Project.findOne({ code, ...(await visibleProjectFilter(user)) });
}

/** Logins a milestone or a task can go to: employees, plus Project Managers and Marketing heads. */
const ASSIGNABLE_ROLES: Array<"employee" | "pm" | "marketing"> = ["employee", "pm", "marketing"];

/**
 * Keeps only real, active logins that `by` may assign work to. Everyone may pick employees; the Super Admin may also pick any
 * Project Manager or Marketing head; a Project Manager or Marketing head may pick only themselves.
 */
export async function validEmployeeCodes(codes: string[], by?: Pick<SessionUser, "role" | "username">): Promise<string[]> {
  const wanted = [...new Set(codes.filter((c) => USERNAME_PATTERN.test(c)))];
  if (!wanted.length) return [];
  await connectDb();
  const rows = await User.find({ username: { $in: wanted }, role: { $in: ASSIGNABLE_ROLES }, active: true }).select("username role").lean();
  return rows.filter((r) => r.role === "employee" || by?.role === "superadmin" || r.username === by?.username).map((r) => r.username);
}

/** Logins on the HR side: employees in an HR department and the HR_ logins. They run HR, not project work. */
export async function hrUsernames(): Promise<Set<string>> {
  await connectDb();
  const departments = await Department.find({ role: "hr" }).select("_id").lean();
  const rows = departments.length ? await Employee.find({ department: { $in: departments.map((d) => d._id) } }).select("username").lean() : [];
  const logins = await User.find({ username: /^HR_\d{3}$/ }).select("username").lean();
  return new Set([...rows.map((r) => r.username), ...logins.map((l) => l.username)]);
}

/** Logins in a department of the "Other" kind (no admin). Only the Super Admin manages their work, so everyone else never sees them. */
export async function otherUsernames(): Promise<Set<string>> {
  await connectDb();
  const departments = await Department.find({ role: "other" }).select("_id").lean();
  const rows = departments.length ? await Employee.find({ department: { $in: departments.map((d) => d._id) } }).select("username").lean() : [];
  return new Set(rows.map((r) => r.username));
}

/**
 * Everyone work can be assigned to: employees first, then Project Managers, then Marketing heads.
 * Pass the viewer's role so a Project Manager or Marketing head does not get the "Other" team in their lists; the Super Admin, and calls without a viewer, get everyone.
 */
export async function activeEmployees(viewer?: Role, forWork = false) {
  await connectDb();
  const rows = await User.find({ role: { $in: ASSIGNABLE_ROLES }, active: true }).select("username fullName role").sort({ username: 1 }).lean();
  const rank = (role: string) => (ASSIGNABLE_ROLES as string[]).indexOf(role);
  const sorted = rows.sort((a, b) => rank(a.role) - rank(b.role) || a.username.localeCompare(b.username));
  if (!viewer || viewer === "superadmin") return sorted;
  // Freelancers are for the Super Admin only. forWork (picking people for milestones and tasks) also leaves out HR people, who run HR rather than project work.
  const hidden = new Set([...(await otherUsernames()), ...(forWork ? await hrUsernames() : [])]);
  return hidden.size ? sorted.filter((p) => !hidden.has(p.username)) : sorted;
}

/** An employee works on a milestone when it names them, or names nobody and they are on that team. */
export function employeeOnMilestone(
  username: string,
  milestone: { assignees: string[]; department: "software" | "marketing" },
  project: { assignees: string[]; marketingAssignees: string[] }
): boolean {
  if (milestone.assignees.length) return milestone.assignees.includes(username);
  return (milestone.department === "marketing" ? project.marketingAssignees : project.assignees).includes(username);
}

export async function recomputeMilestone(milestoneId: mongoose.Types.ObjectId) {
  const milestone = await Milestone.findById(milestoneId);
  if (!milestone) return;
  const statuses = (await Task.find({ milestoneId }).select("status").lean()).map((t) => t.status as TaskStatus);
  const next = nextMilestoneStatus(milestone.status as MilestoneStatus, statuses);
  if (next !== milestone.status) {
    milestone.status = next;
    await milestone.save();
  }
  await syncProjectStatus(milestone.projectId);
}

/**
 * Each part of a project is Completed once it has milestones and every one is Done, and goes back to In progress when a milestone is added,
 * reopened or removed. The whole project is Completed when every part it has is. On hold and archived projects keep their own status.
 */
export async function syncProjectStatus(projectId: mongoose.Types.ObjectId) {
  const project = await Project.findById(projectId).select("type status archived softwareStatus marketingStatus").lean();
  if (!project) return;
  const milestones = await Milestone.find({ projectId }).select("department status").lean();
  const partDone = (part: string) => {
    const mine = milestones.filter((m) => m.department === part);
    return mine.length > 0 && mine.every((m) => m.status === "done");
  };
  const softwareStatus = partDone("software") ? "completed" : "in-progress";
  const marketingStatus = partDone("marketing") ? "completed" : "in-progress";
  const parts = project.type === "both" ? ["software", "marketing"] : [project.type];
  const finished = parts.every(partDone);
  const update: Record<string, string> = {};
  if (softwareStatus !== project.softwareStatus) update.softwareStatus = softwareStatus;
  if (marketingStatus !== project.marketingStatus) update.marketingStatus = marketingStatus;
  if (!project.archived && (project.status === "in-progress" || project.status === "completed")) {
    const next = finished ? "completed" : "in-progress";
    if (next !== project.status) update.status = next;
  }
  if (Object.keys(update).length) await Project.updateOne({ _id: projectId }, update);
}

/** Logins on the marketing side: employees in a Marketing department, and the Marketing heads (MD). Everyone else is on the software side. */
export async function marketingUsernames(): Promise<Set<string>> {
  await connectDb();
  const departments = await Department.find({ role: "marketing" }).select("_id").lean();
  const rows = departments.length ? await Employee.find({ department: { $in: departments.map((d) => d._id) } }).select("username").lean() : [];
  const heads = await User.find({ role: "marketing" }).select("username").lean();
  return new Set([...rows.map((r) => r.username), ...heads.map((h) => h.username)]);
}

/** What a Project Manager or Marketing head must not see: the Other team's logins, and the milestones that belong only to them. */
export type HiddenWork = { people: string[]; milestones: mongoose.Types.ObjectId[] };
const NOTHING_HIDDEN: HiddenWork = { people: [], milestones: [] };

/** The Other team's work to leave out for this role. Empty for everyone but a Project Manager or Marketing head, so the Super Admin sees it all. */
export async function hiddenWorkFor(role: Role): Promise<HiddenWork> {
  if (role !== "pm" && role !== "marketing") return NOTHING_HIDDEN;
  const people = [...(await otherUsernames())];
  if (!people.length) return NOTHING_HIDDEN;
  const touched = await Milestone.find({ assignees: { $in: people } }).select("_id assignees").lean();
  const milestones = touched.filter((m) => m.assignees.every((a) => people.includes(a))).map((m) => m._id as mongoose.Types.ObjectId);
  return { people, milestones };
}

/** Leaves the Other team out of a project's milestones and tasks: their tasks and their own milestones go, and their names are taken off a milestone shared with others. */
export function withoutHiddenWork<M extends { _id: unknown; assignees: string[] }, T extends { milestoneId: unknown; assigneeCode?: string | null }>(hidden: HiddenWork, milestones: M[], tasks: T[]): { milestones: M[]; tasks: T[] } {
  if (!hidden.people.length) return { milestones, tasks };
  const gone = new Set(hidden.milestones.map(String));
  return {
    milestones: milestones.filter((m) => !gone.has(String(m._id))).map((m) => (m.assignees.some((a) => hidden.people.includes(a)) ? { ...m, assignees: m.assignees.filter((a) => !hidden.people.includes(a)) } : m)),
    tasks: tasks.filter((t) => !gone.has(String(t.milestoneId)) && !(t.assigneeCode && hidden.people.includes(t.assigneeCode))),
  };
}

/** The status of each project as this role sees it, with the Other team's milestones left out. Without hidden work it is simply the stored status. */
export async function visibleStatuses<P extends { _id: mongoose.Types.ObjectId; status: string; type: string; softwareStatus?: string | null; marketingStatus?: string | null }>(role: Role, projects: P[], hidden: HiddenWork): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!projects.length || !hidden.milestones.length) {
    for (const p of projects) out.set(String(p._id), statusFor(role, p));
    return out;
  }
  const rows = await Milestone.find({ projectId: { $in: projects.map((p) => p._id) } }).select("projectId department status").lean();
  const gone = new Set(hidden.milestones.map(String));
  for (const p of projects) {
    const all = rows.filter((m) => String(m.projectId) === String(p._id));
    out.set(String(p._id), visibleStatus(role, p, all.filter((m) => !gone.has(String(m._id))), all.some((m) => gone.has(String(m._id)))));
  }
  return out;
}
