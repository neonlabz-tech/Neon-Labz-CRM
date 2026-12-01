"use server";

import mongoose from "mongoose";
import { revalidatePath } from "next/cache";
import { writeAudit } from "@/lib/audit";
import { requireAction } from "@/lib/auth";
import { canReviewTask, reviewerRoles } from "@/lib/company-review";
import { connectDb } from "@/lib/db";
import { done, fail, invalid } from "@/lib/form";
import { notifyRole, notifyUsers } from "@/lib/notify";
import { marketingUsernames } from "@/lib/project-access";
import { cleanRich } from "@/lib/rich-text";
import { CompanyMilestone } from "@/models/company-milestone";
import { CompanyTask } from "@/models/company-task";
import { User } from "@/models/user";
import { companyMilestoneSchema, companyTaskSchema } from "@/schemas/company-task";
import type { ActionState } from "@/types";

const PEOPLE = ["employee", "pm", "marketing", "sales"] as const;
const NOT_FOUND = "That item was not found.";
const refresh = () => { revalidatePath("/company-tasks"); revalidatePath("/my-work"); };

/** The role of the person who took a task and whether they are on the marketing side, to know who reviews it. */
async function assigneeInfo(username: string) {
  const [user, marketing] = await Promise.all([User.findOne({ username }).select("role").lean(), marketingUsernames()]);
  return { role: (user?.role ?? "employee") as "employee", marketing: marketing.has(username) };
}

/** Super Admin: add a company milestone, or save changes to one (a hidden id means an edit). */
export async function saveCompanyMilestoneAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAction("company.manage");
  const parsed = companyMilestoneSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);
  const { id, ...data } = { ...parsed.data, description: cleanRich(parsed.data.description) };
  await connectDb();
  if (id) {
    if (!mongoose.isValidObjectId(id)) return fail(NOT_FOUND);
    const updated = await CompanyMilestone.updateOne({ _id: id }, { $set: data });
    if (!updated.matchedCount) return fail(NOT_FOUND);
  } else {
    await CompanyMilestone.create({ ...data, createdBy: admin.username });
  }
  await writeAudit(admin.username, id ? "company.milestone.saved" : "company.milestone.added", { title: data.title });
  refresh();
  return done(id ? "Milestone saved." : "Company milestone added. Now add its tasks.");
}

export async function deleteCompanyMilestoneAction(id: string): Promise<ActionState> {
  const admin = await requireAction("company.manage");
  if (!mongoose.isValidObjectId(id)) return fail(NOT_FOUND);
  await connectDb();
  const removed = await CompanyMilestone.findByIdAndDelete(id).select("title").lean();
  if (!removed) return fail(NOT_FOUND);
  await CompanyTask.deleteMany({ milestoneId: id });
  await writeAudit(admin.username, "company.milestone.deleted", { title: removed.title });
  refresh();
  return done("Milestone and its tasks deleted.");
}

/** Super Admin: add a task to a company milestone, or save changes to one. */
export async function saveCompanyTaskAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAction("company.manage");
  const parsed = companyTaskSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);
  const { id, milestoneId, ...data } = { ...parsed.data, description: cleanRich(parsed.data.description) };
  if (!mongoose.isValidObjectId(milestoneId)) return fail(NOT_FOUND);
  await connectDb();
  const milestone = await CompanyMilestone.findById(milestoneId).select("title dueDate").lean();
  if (!milestone) return fail(NOT_FOUND);
  // A task with no date of its own is due when its milestone is.
  const fields = { ...data, dueDate: data.dueDate || milestone.dueDate || "" };
  if (id) {
    if (!mongoose.isValidObjectId(id)) return fail(NOT_FOUND);
    const updated = await CompanyTask.updateOne({ _id: id, milestoneId }, { $set: fields });
    if (!updated.matchedCount) return fail(NOT_FOUND);
  } else {
    await CompanyTask.create({ ...fields, milestoneId, createdBy: admin.username });
    await Promise.all(PEOPLE.map((role) => notifyRole(role, `New company task in “${milestone.title}”: ${data.title}. Take it if you can.`, "/company-tasks")));
  }
  await writeAudit(admin.username, id ? "company.task.saved" : "company.task.added", { title: data.title });
  refresh();
  return done(id ? "Task saved." : "Task added.");
}

export async function deleteCompanyTaskAction(id: string): Promise<ActionState> {
  const admin = await requireAction("company.manage");
  if (!mongoose.isValidObjectId(id)) return fail(NOT_FOUND);
  await connectDb();
  const removed = await CompanyTask.findByIdAndDelete(id).select("title").lean();
  if (!removed) return fail(NOT_FOUND);
  await writeAudit(admin.username, "company.task.deleted", { title: removed.title });
  refresh();
  return done("Task deleted.");
}

/** Take a task. The check and the save are one step, so two people can never take the same task. */
export async function takeCompanyTaskAction(id: string): Promise<ActionState> {
  const user = await requireAction("company.take");
  if (!mongoose.isValidObjectId(id)) return fail(NOT_FOUND);
  await connectDb();
  const result = await CompanyTask.updateOne({ _id: id, assignee: "" }, { $set: { assignee: user.username, takenAt: new Date(), status: "not-started", completedAt: null, doneAt: null } });
  if (!result.modifiedCount) return fail("This task is already taken.");
  const task = await CompanyTask.findById(id).select("title").lean();
  await notifyRole("superadmin", `${user.username} took the company task “${task?.title ?? ""}”.`, "/company-tasks");
  refresh();
  return done("It is yours now. It is also in My work.");
}

/** Give a task back, as long as work on it has not started. */
export async function releaseCompanyTaskAction(id: string): Promise<ActionState> {
  const user = await requireAction("company.take");
  if (!mongoose.isValidObjectId(id)) return fail(NOT_FOUND);
  await connectDb();
  const result = await CompanyTask.updateOne({ _id: id, assignee: user.username, status: "not-started" }, { $set: { assignee: "", takenAt: null } });
  if (!result.modifiedCount) return fail("A task you have started cannot be given back.");
  refresh();
  return done("Released. Someone else can take it now.");
}

/** Super Admin or the person's reviewer: take a started task back, so it is Open again and anyone can take it. Done tasks stay. */
export async function takeBackCompanyTaskAction(id: string): Promise<ActionState> {
  const user = await requireAction("company.view");
  if (!mongoose.isValidObjectId(id)) return fail(NOT_FOUND);
  await connectDb();
  const task = await CompanyTask.findById(id);
  if (!task || !task.assignee) return fail(NOT_FOUND);
  if (task.status === "done") return fail("A Done task cannot be taken back.");
  if (!canReviewTask(user.role, await assigneeInfo(task.assignee))) return fail("You do not manage this person's tasks.");
  const previous = task.assignee;
  task.assignee = "";
  task.takenAt = null;
  task.status = "not-started";
  task.completedAt = null;
  task.doneAt = null;
  await task.save();
  await notifyUsers([previous], `${user.username} took “${task.title}” back. It is open for someone else.`, "/company-tasks");
  await writeAudit(user.username, "company.task.takeback", { title: task.title, from: previous });
  refresh();
  return done("Taken back. It is Open again.");
}

/** The person who took the task moves it: To Do, In Progress, or Ready for review. Only a reviewer can set Done. */
export async function moveCompanyTaskAction(id: string, status: "not-started" | "in-progress" | "completed"): Promise<ActionState> {
  const user = await requireAction("company.take");
  if (!mongoose.isValidObjectId(id) || !["not-started", "in-progress", "completed"].includes(status)) return fail("That move is not allowed.");
  await connectDb();
  const task = await CompanyTask.findOne({ _id: id, assignee: user.username });
  if (!task) return fail("This task is not yours.");
  if (task.status === "done") return fail("This task is already marked Done.");
  if (task.status === status) return fail("It is already there.");
  task.status = status;
  task.completedAt = status === "completed" ? task.completedAt ?? new Date() : null;
  await task.save();
  if (status === "completed") {
    const roles = reviewerRoles(await assigneeInfo(user.username));
    await Promise.all(roles.map((role) => notifyRole(role, `${user.username} finished the company task “${task.title}”. It is ready for review.`, "/company-tasks")));
  }
  refresh();
  return done(status === "completed" ? "Sent for review." : status === "in-progress" ? "Started." : "Moved back to To Do.");
}

/** A reviewer marks a finished task Done, or sends it back to In Progress. */
export async function reviewCompanyTaskAction(id: string, status: "done" | "in-progress"): Promise<ActionState> {
  const user = await requireAction("company.view");
  if (!mongoose.isValidObjectId(id) || !["done", "in-progress"].includes(status)) return fail("That move is not allowed.");
  await connectDb();
  const task = await CompanyTask.findById(id);
  if (!task || !task.assignee) return fail(NOT_FOUND);
  if (!canReviewTask(user.role, await assigneeInfo(task.assignee))) return fail("You do not review this person's tasks.");
  if (status === "done" && task.status !== "completed") return fail("Only a task that is ready for review can be marked Done.");
  if (status === "in-progress" && task.status !== "completed" && task.status !== "done") return fail("Nothing to send back.");
  task.status = status;
  if (status === "done") task.doneAt = new Date();
  else { task.doneAt = null; task.completedAt = null; }
  await task.save();
  await notifyUsers([task.assignee], status === "done" ? `${user.username} marked “${task.title}” as Done. You earn 1 point.` : `${user.username} sent “${task.title}” back to In Progress.`, "/company-tasks");
  await writeAudit(user.username, "company.task.status", { title: task.title, to: status });
  refresh();
  return done(status === "done" ? "Marked Done." : "Sent back.");
}
