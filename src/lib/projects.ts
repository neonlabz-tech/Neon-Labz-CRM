import type { Role } from "./permissions";

export const PROJECT_TYPES = ["software", "marketing", "both"] as const;
export type ProjectType = (typeof PROJECT_TYPES)[number];
export const DEPARTMENTS = ["software", "marketing"] as const;
export type Department = (typeof DEPARTMENTS)[number];
export const PROJECT_STATUS = { "in-progress": "In progress", completed: "Completed", "on-hold": "On hold" } as const;
export const MILESTONE_STATUS = { pending: "Pending", "in-progress": "In progress", "at-risk": "At risk", done: "Done" } as const;
export const TASK_STATUS = { "not-started": "To Do", "in-progress": "In Progress", completed: "Ready for review", waiting: "Waiting for approval", done: "Done" } as const;
export const PRIORITY = { critical: "Critical", high: "High", medium: "Medium", low: "Low" } as const;

export type TaskStatus = keyof typeof TASK_STATUS;
export type MilestoneStatus = keyof typeof MILESTONE_STATUS;

/** The status a person sees. On a project with both parts, the Project Manager sees the software part and Marketing the marketing part; everyone else sees the whole project. */
export function statusFor(role: Role, project: { status: string; type: string; softwareStatus?: string | null; marketingStatus?: string | null }): string {
  if (project.type !== "both" || project.status === "on-hold") return project.status;
  if (role === "pm") return project.softwareStatus ?? project.status;
  if (role === "marketing") return project.marketingStatus ?? project.status;
  return project.status;
}

/** "Software Completed · Marketing In progress" for a project with both parts that is not on hold; empty otherwise. */
export function partsLine(project: { status: string; type: string; softwareStatus?: string | null; marketingStatus?: string | null }): string {
  if (project.type !== "both" || project.status === "on-hold") return "";
  const label = (value?: string | null) => PROJECT_STATUS[(value ?? project.status) as keyof typeof PROJECT_STATUS];
  return `Software ${label(project.softwareStatus)} · Marketing ${label(project.marketingStatus)}`;
}

export const defaultDepartment = (type: ProjectType): Department => (type === "marketing" ? "marketing" : "software");

/** Project managers run software work, marketing runs marketing work, the Super Admin runs everything. */
export function canEditProjectShell(role: Role, type: ProjectType): boolean {
  if (role === "superadmin") return true;
  if (role === "pm") return type !== "marketing";
  if (role === "marketing") return type === "marketing";
  return false;
}

/** A role as the project pages see it: a team lead is an employee who plans one part of a project, Tech (software) or Marketing. */
export type ProjectRole = Role | "lead-software" | "lead-marketing";
export const projectRole = (user: { role: Role; lead?: boolean; leadDepartment?: Department }): ProjectRole =>
  user.lead ? (user.leadDepartment === "marketing" ? "lead-marketing" : "lead-software") : user.role;

/** The part of a project a person plans: Marketing heads and marketing team leads plan marketing, everyone else software. */
export const partOf = (user: { role: Role; lead?: boolean; leadDepartment?: Department }): Department =>
  user.role === "marketing" || (user.lead && user.leadDepartment === "marketing") ? "marketing" : "software";

export function canManageDepartment(role: ProjectRole, type: ProjectType, department: Department): boolean {
  if (role === "superadmin") return true;
  // A team lead plans one part (Tech or Marketing) of the projects they are on, like the Project Manager or the Marketing head.
  if (role === "lead-software") return type !== "marketing" && department === "software";
  if (role === "lead-marketing") return type !== "software" && department === "marketing";
  if (role === "pm") return type !== "marketing" && department === "software";
  if (role === "marketing") return type !== "software" && department === "marketing";
  return false;
}

/** The statuses a task can have. "Waiting for approval" (waiting on the client) exists only on marketing tasks. */
export function taskStatusKeys(department: string): TaskStatus[] {
  return (Object.keys(TASK_STATUS) as TaskStatus[]).filter((s) => s !== "waiting" || department === "marketing");
}

/** Employees can set To Do, In Progress and Ready for review. Only a manager can set Waiting for approval or Done, or move a task out of them. */
export function employeeMayMove(current: TaskStatus, next: TaskStatus): boolean {
  const managerOnly = (s: TaskStatus) => s === "done" || s === "waiting";
  return !managerOnly(current) && !managerOnly(next);
}

/** A milestone is finished when it has tasks and every one of them is Done; otherwise it is In progress once any task has started, and Pending before that. */
export function nextMilestoneStatus(current: MilestoneStatus, taskStatuses: TaskStatus[]): MilestoneStatus {
  const complete = taskStatuses.length > 0 && taskStatuses.every((s) => s === "done");
  if (complete) return "done";
  if (current === "at-risk") return current;
  return taskStatuses.some((s) => s !== "not-started") ? "in-progress" : "pending";
}

/** Stamps the completed and done times the same way the old board did. */
export function stampTask(status: TaskStatus, previous: { completedAt?: Date | null; doneAt?: Date | null } = {}) {
  const now = new Date();
  if (status === "completed" || status === "waiting") return { completedAt: previous.completedAt ?? now, doneAt: null };
  if (status === "done") return { completedAt: previous.completedAt ?? now, doneAt: previous.doneAt ?? now };
  return { completedAt: null, doneAt: null };
}

/**
 * The status a Project Manager or Marketing head sees once the Other team's milestones are left out: their part is Completed when every milestone they can still see is Done.
 * Everyone else, and projects with nothing hidden, keep the stored status.
 */
export function visibleStatus(role: Role, project: { status: string; type: string; softwareStatus?: string | null; marketingStatus?: string | null }, milestones: { department: string; status: string }[], hasHidden: boolean): string {
  const stored = statusFor(role, project);
  if (!hasHidden || (stored !== "in-progress" && stored !== "completed")) return stored;
  const part = role === "marketing" ? "marketing" : "software";
  const mine = milestones.filter((m) => m.department === part);
  return mine.length > 0 && mine.every((m) => m.status === "done") ? "completed" : "in-progress";
}
