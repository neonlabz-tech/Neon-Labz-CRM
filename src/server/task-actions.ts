"use server";

import { cleanRich } from "@/lib/rich-text";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { connectDb } from "@/lib/db";
import { addDays, todayISO } from "@/lib/dates";
import { nextSeq, taskCode } from "@/lib/counters";
import { done, fail, invalid } from "@/lib/form";
import { notifyRole, notifyUsers } from "@/lib/notify";
import { employeeOnMilestone, findProject, isId, marketingUsernames, otherUsernames, recomputeMilestone, validEmployeeCodes } from "@/lib/project-access";
import { can } from "@/lib/permissions";
import { canManageDepartment, employeeMayMove, projectRole, stampTask, TASK_STATUS, type TaskStatus } from "@/lib/projects";
import { taskSchema } from "@/schemas/project";
import { Milestone } from "@/models/milestone";
import { Task } from "@/models/task";
import type { ActionState } from "@/types";

function refresh(code: string) {
  revalidatePath("/projects");
  revalidatePath(`/projects/${code}`);
  revalidatePath("/my-work");
  revalidatePath("/my-projects");
}

export async function saveTaskAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (user.role !== "employee" && !can(user.role, "projects.manage")) return fail("You cannot change tasks.");
  const parsed = taskSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);
  const { id, projectCode: code, milestoneId, finishedOn, ...data } = { ...parsed.data, description: cleanRich(parsed.data.description) };

  const project = await findProject(user, code);
  const milestone = project && isId(milestoneId) ? await Milestone.findOne({ _id: milestoneId, projectId: project._id }) : null;
  if (!project || !milestone) return fail("Project or milestone not found.");
  const existing = id && isId(id) ? await Task.findOne({ _id: id, projectId: project._id }) : null;
  if (id && !existing) return fail("Task not found.");

  // Task dates must stay inside the milestone's own start and due dates (only checked when the date is new or changed).
  const outside = (d: string) => Boolean(d) && ((milestone.startDate && d < milestone.startDate) || (milestone.dueDate && d > milestone.dueDate));
  const range = `${milestone.startDate || "…"} → ${milestone.dueDate || "…"}`;
  if (data.startDate && data.startDate !== existing?.startDate && outside(data.startDate)) return fail(`Start date must be within the milestone dates (${range}).`);
  // Only the Super Admin can move a task past its milestone; the milestone due date then moves to the same day.
  const extendMilestone = user.role === "superadmin" && Boolean(data.dueDate) && data.dueDate !== existing?.dueDate && Boolean(milestone.dueDate) && data.dueDate > milestone.dueDate;
  if (data.dueDate && data.dueDate !== existing?.dueDate && !extendMilestone && outside(data.dueDate)) return fail(`Due date must be within the milestone dates (${range}).`);

  // Only the Super Admin can change a due date once it is less than 2 days away, or has passed.
  if (existing?.dueDate && data.dueDate !== existing.dueDate && user.role !== "superadmin" && todayISO() > addDays(existing.dueDate, -2)) {
    return fail("The due date can only be changed up to 2 days before it. Ask the Super Admin to change it.");
  }

  const lane = milestone.department;
  // A team lead plans the software part like a manager; everyone else who is an employee works on their own tasks only.
  const asEmployee = user.role === "employee" && !canManageDepartment(projectRole(user), project.type, lane);
  let assigneeCode = data.assigneeCode;
  let addedToMilestone = false;
  let status = data.status as TaskStatus;
  if (status === "waiting" && lane !== "marketing") return fail("Waiting for approval is only for marketing tasks.");

  if (asEmployee) {
    if (!employeeOnMilestone(user.username, milestone, project)) return fail("This milestone is not assigned to you.");
    if (milestone.status === "done") return fail("This milestone is finished. Wait for the next assignment.");
    if (existing && existing.assigneeCode !== user.username) return fail("This task belongs to another employee.");
    if (existing?.status === "done") return fail("The project manager has already marked this task done.");
    if (!employeeMayMove(existing?.status as TaskStatus ?? "not-started", status)) return fail("Only the manager can set Done or Waiting for approval, or move a task out of them.");
    assigneeCode = user.username;
  } else {
    if (!canManageDepartment(projectRole(user), project.type, lane)) return fail("You cannot manage tasks in this part of the project.");
    if (assigneeCode && !(await validEmployeeCodes([assigneeCode], user)).length) return fail("Choose an active person from the list.");
    // The Super Admin can give a task to any active person, whatever their team; a manager keeps to the lane's own team.
    if (assigneeCode && user.role !== "superadmin" && !user.lead && (await marketingUsernames()).has(assigneeCode) !== (lane === "marketing")) return fail(lane === "marketing" ? "Choose someone from the marketing team." : "Choose someone from the software team.");
    if (assigneeCode && milestone.assignees.length && !milestone.assignees.includes(assigneeCode)) {
      // The Super Admin reassigns freely: the person is added to the milestone, so the task and its project show on their side.
      if (user.role !== "superadmin") return fail("Assign that employee to this milestone first.");
      milestone.assignees.push(assigneeCode);
      addedToMilestone = true;
    }
  }

  await connectDb();
  const fields = { ...data, status, assigneeCode, department: lane, milestoneId: milestone._id, projectId: project._id, ...stampTask(status, existing ?? {}) };
  // A form without the task type (an employee's) leaves what is stored as it is.
  if (fields.taskType === undefined) delete fields.taskType;
  // The Super Admin can record the real finish day for work that was done before it was added here. Score, late days and activity use that day.
  if (finishedOn && user.role === "superadmin") {
    if (status !== "done") return fail("\"Finished on\" works only when the status is Done.");
    if (finishedOn > todayISO()) return fail("The finished date cannot be in the future.");
    const at = new Date(Math.min(new Date(`${finishedOn}T17:00:00+05:30`).getTime(), Date.now()));
    Object.assign(fields, { completedAt: at, doneAt: at });
  }
  const before = existing?.status;
  const previousAssignee = existing?.assigneeCode ?? "";
  let saved;
  if (existing) {
    Object.assign(existing, fields);
    saved = await existing.save();
  } else {
    saved = await Task.create({ ...fields, code: taskCode(await nextSeq("task")), createdBy: user.username });
  }
  if (extendMilestone || addedToMilestone) {
    if (extendMilestone) milestone.dueDate = data.dueDate;
    await milestone.save();
  }
  await recomputeMilestone(milestone._id);

  // Whoever had the task before is told it moved to someone else.
  if (!asEmployee && previousAssignee && previousAssignee !== assigneeCode) {
    await notifyUsers([previousAssignee], `${user.username} reassigned “${saved.title}” on ${project.name} to ${assigneeCode || "nobody"}.`, `/projects/${code}`);
  }
  if (!asEmployee && assigneeCode && assigneeCode !== previousAssignee) {
    await notifyUsers([assigneeCode], `${user.username} assigned you “${saved.title}” on ${project.name}.`, `/projects/${code}`);
  }
  if (!asEmployee && status === "done" && existing?.status !== "done" && assigneeCode) {
    await notifyUsers([assigneeCode], `${user.username} marked “${saved.title}” as done.`, `/projects/${code}`);
  }
  if (!asEmployee && status === "waiting" && existing?.status !== "waiting" && assigneeCode) {
    await notifyUsers([assigneeCode], `${user.username} moved “${saved.title}” to Waiting for approval.`, `/projects/${code}`);
  }
  if (!asEmployee && before === "done" && status !== "done" && assigneeCode) {
    await notifyUsers([assigneeCode], `${user.username} moved “${saved.title}” back to ${TASK_STATUS[status]}.`, `/projects/${code}`);
  }
  if (before && before !== status) {
    await writeAudit(user.username, "task.status", { task: saved.title, project: project.name, milestone: milestone.title, from: before, to: status });
  }
  if (asEmployee && lane === "marketing" && !(await otherUsernames()).has(user.username)) await notifyRole("marketing", `${user.username} updated work on ${project.name}.`, `/projects/${code}`);

  refresh(code);
  return done(extendMilestone ? `Task saved. The milestone due date moved to ${data.dueDate} too.${project.dueDate && data.dueDate > project.dueDate ? ` The project due date (${project.dueDate}) is earlier; change it separately.` : ""}` : existing ? "Task saved." : "Task added.");
}

export async function moveTaskAction(code: string, taskId: string, status: TaskStatus): Promise<ActionState> {
  const user = await requireUser();
  if (!(status in TASK_STATUS) || !isId(taskId)) return fail("That move is not allowed.");
  const project = await findProject(user, code);
  const task = project ? await Task.findOne({ _id: taskId, projectId: project._id }) : null;
  const milestone = task ? await Milestone.findById(task.milestoneId) : null;
  if (!project || !task || !milestone) return fail("Task not found.");
  if (status === "waiting" && task.department !== "marketing") return fail("Waiting for approval is only for marketing tasks.");
  const asEmployee = user.role === "employee" && !canManageDepartment(projectRole(user), project.type, task.department);

  if (asEmployee) {
    if (task.assigneeCode !== user.username) return fail("This task belongs to another employee.");
    if (milestone.status === "done") return fail("This milestone is finished.");
    if (!employeeMayMove(task.status as TaskStatus, status)) return fail("Only the manager can set Done or Waiting for approval, or move a task out of them.");
  } else if (!canManageDepartment(projectRole(user), project.type, task.department)) {
    return fail("You cannot manage tasks in this part of the project.");
  }

  const before = task.status;
  Object.assign(task, { status, ...stampTask(status, task) });
  await task.save();
  await recomputeMilestone(milestone._id);
  await writeAudit(user.username, "task.status", { task: task.title, project: project.name, milestone: milestone.title, from: before, to: status });
  if (!asEmployee && status === "done" && before !== "done" && task.assigneeCode) {
    await notifyUsers([task.assigneeCode], `${user.username} marked “${task.title}” as done.`, `/projects/${code}`);
  }
  if (!asEmployee && status === "waiting" && before !== "waiting" && task.assigneeCode) {
    await notifyUsers([task.assigneeCode], `${user.username} moved “${task.title}” to Waiting for approval.`, `/projects/${code}`);
  }
  if (!asEmployee && before === "done" && status !== "done" && task.assigneeCode) {
    await notifyUsers([task.assigneeCode], `${user.username} moved “${task.title}” back to ${TASK_STATUS[status]}.`, `/projects/${code}`);
  }
  if (asEmployee && task.department === "marketing" && !(await otherUsernames()).has(user.username)) await notifyRole("marketing", `${user.username} moved “${task.title}” to ${TASK_STATUS[status]}.`, `/projects/${code}`);
  refresh(code);
  return done(`Moved to ${TASK_STATUS[status]}.`);
}

export async function deleteTaskAction(code: string, taskId: string): Promise<ActionState> {
  const user = await requireUser();
  const project = await findProject(user, code);
  const task = project && isId(taskId) ? await Task.findOne({ _id: taskId, projectId: project._id }) : null;
  if (!project || !task) return fail("Task not found.");
  if (!canManageDepartment(projectRole(user), project.type, task.department)) return fail("You cannot delete this task.");
  await task.deleteOne();
  await recomputeMilestone(task.milestoneId);
  await writeAudit(user.username, "task.deleted", { code: task.code });
  refresh(code);
  return done("Task deleted.");
}
