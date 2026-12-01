"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { connectDb } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { done, fail } from "@/lib/form";
import { notifyRole, notifyUsers } from "@/lib/notify";
import { findProject, isId } from "@/lib/project-access";
import { Extension } from "@/models/extension";
import { Milestone } from "@/models/milestone";
import { Project } from "@/models/project";
import { Task } from "@/models/task";
import type { ActionState } from "@/types";

/** The PM, MD or employee asks the Super Admin to move a due date that is now locked. */
export async function requestExtensionAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (user.role === "superadmin") return fail("You can change the due date yourself.");
  const code = String(formData.get("projectCode") ?? "");
  const taskId = String(formData.get("taskId") ?? "");
  const newDue = String(formData.get("newDue") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(newDue)) return fail("Choose the new due date.");
  if (reason.length < 5) return fail("Write the reason for the extension.");
  const project = await findProject(user, code);
  const task = project && isId(taskId) ? await Task.findOne({ _id: taskId, projectId: project._id }) : null;
  if (!project || !task) return fail("Task not found.");
  if (user.role === "employee" && task.assigneeCode !== user.username) return fail("This task belongs to another employee.");
  if (newDue <= task.dueDate) return fail("The new due date must be after the current one.");
  if (newDue < todayISO()) return fail("The new due date cannot be in the past.");
  await connectDb();
  if (await Extension.exists({ taskId: task._id, status: "pending" })) return fail("An extension request for this task is already waiting for the Super Admin.");
  await Extension.create({ taskId: task._id, projectCode: code, taskTitle: task.title, requestedBy: user.username, assigneeCode: task.assigneeCode, currentDue: task.dueDate, newDue, reason });
  await notifyRole("superadmin", `${user.username} asked to move “${task.title}” (${project.name}) from ${task.dueDate} to ${newDue}.`, "/extensions");
  revalidatePath("/extensions");
  return done("Request sent to the Super Admin.");
}

export async function decideExtensionAction(id: string, approve: boolean): Promise<ActionState> {
  const user = await requireUser();
  if (user.role !== "superadmin") return fail("Only the Super Admin can decide this.");
  if (!isId(id)) return fail("Request not found.");
  await connectDb();
  const request = await Extension.findOne({ _id: id, status: "pending" });
  if (!request) return fail("This request was already decided.");
  let moved = "";
  let late = "";
  if (approve) {
    const task = await Task.findById(request.taskId);
    if (!task) return fail("The task no longer exists.");
    task.dueDate = request.newDue;
    await task.save();
    // The milestone is never due before its tasks: it moves to the same day.
    const milestone = await Milestone.findById(task.milestoneId);
    if (milestone && milestone.dueDate && request.newDue > milestone.dueDate) {
      moved = `the milestone due date moved to ${request.newDue} too`;
      milestone.dueDate = request.newDue;
      await milestone.save();
    }
    const project = await Project.findById(task.projectId).select("dueDate").lean();
    if (project?.dueDate && request.newDue > project.dueDate) late = ` The project due date (${project.dueDate}) is earlier; change it separately.`;
  }
  request.status = approve ? "approved" : "rejected";
  request.decidedBy = user.username;
  request.decidedAt = new Date();
  await request.save();
  await writeAudit(user.username, approve ? "task.extension.approved" : "task.extension.rejected", { task: request.taskTitle, from: request.currentDue, to: request.newDue });
  const text = `${approve ? "Approved" : "Rejected"}: due date of “${request.taskTitle}” ${approve ? `moved to ${request.newDue}${moved ? `, ${moved}` : ""}` : "stays " + request.currentDue}.`;
  await notifyUsers([...new Set([request.requestedBy, request.assigneeCode].filter(Boolean))], text, `/projects/${request.projectCode}`);
  for (const path of ["/extensions", "/projects", `/projects/${request.projectCode}`, "/my-work"]) revalidatePath(path);
  return done(approve ? `Extension approved${moved ? `, ${moved}` : ""}.${late}` : "Extension rejected.");
}
