"use server";

import mongoose from "mongoose";
import { revalidatePath, revalidateTag } from "next/cache";
import { writeAudit } from "@/lib/audit";
import { requireAction } from "@/lib/auth";
import { canReviewTask, reviewerRoles } from "@/lib/company-review";
import { connectDb } from "@/lib/db";
import { done, fail, invalid } from "@/lib/form";
import { notifyRole, notifyUsers } from "@/lib/notify";
import { escapeRegex } from "@/lib/pagination";
import { marketingUsernames, otherUsernames } from "@/lib/project-access";
import { cleanRich } from "@/lib/rich-text";
import { CompanyItem } from "@/models/company-item";
import { Notice } from "@/models/notice";
import { User } from "@/models/user";
import { companyTaskSchema } from "@/schemas/company-task";
import type { ActionState } from "@/types";

const PEOPLE = ["employee", "pm", "marketing", "sales", "saleshead"] as const;
const NOT_FOUND = "That task was not found.";
const refresh = () => { revalidatePath("/company-tasks"); revalidatePath("/my-work"); revalidateTag("company-open-tasks", "max"); revalidateTag("contribution-race", "max"); };
const ok = (id: string) => mongoose.isValidObjectId(id);

/** The role of the person who took a task and whether they are on the marketing side, to know who reviews it. */
async function memberInfo(username: string) {
  const [user, marketing, other] = await Promise.all([User.findOne({ username }).select("role").lean(), marketingUsernames(), otherUsernames()]);
  return { role: (user?.role ?? "employee") as "employee", marketing: marketing.has(username), other: other.has(username) };
}

/** Super Admin: add a company task, or save changes to one (a hidden id means an edit). */
export async function saveCompanyTaskAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAction("company.manage");
  const parsed = companyTaskSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);
  const { id, ...data } = { ...parsed.data, description: cleanRich(parsed.data.description) };
  await connectDb();
  if (id) {
    if (!ok(id)) return fail(NOT_FOUND);
    const item = await CompanyItem.findById(id).select("takers").lean();
    if (!item) return fail(NOT_FOUND);
    if (data.members > 0 && data.members < item.takers.length) return fail(`${item.takers.length} people already took it. It needs at least ${item.takers.length}.`);
    await CompanyItem.updateOne({ _id: id }, { $set: data });
  } else {
    await CompanyItem.create({ ...data, createdBy: admin.username });
    await Promise.all(PEOPLE.map((role) => notifyRole(role, `New company task: ${data.title}. Take it if you can.`, "/company-tasks")));
  }
  await writeAudit(admin.username, id ? "company.task.saved" : "company.task.added", { title: data.title });
  refresh();
  return done(id ? "Task saved." : "Company task added.");
}

export async function deleteCompanyTaskAction(id: string): Promise<ActionState> {
  const admin = await requireAction("company.manage");
  if (!ok(id)) return fail(NOT_FOUND);
  await connectDb();
  const removed = await CompanyItem.findByIdAndDelete(id).select("title legacyId").lean();
  if (!removed) return fail(NOT_FOUND);
  // A task copied over from the old company milestones would be copied again at every server start (the live site too, until it has this fix).
  // So the old record it came from is erased as well; nothing is left to copy.
  if (removed.legacyId) await mongoose.connection.db?.collection("companytasks").deleteOne({ _id: removed.legacyId }).catch(() => undefined);
  // Its "New company task" notifications go too, so nobody is pointed at a task that is gone.
  await Notice.deleteMany({ link: "/company-tasks", text: { $regex: `^New company task: ${escapeRegex(removed.title)}\\.` } }).catch(() => undefined);
  await writeAudit(admin.username, "company.task.deleted", { title: removed.title });
  refresh();
  return done("Task deleted.");
}

/** Take a place on a task. The check and the save are one step, so more people than the task needs can never take it. */
export async function takeCompanyTaskAction(id: string): Promise<ActionState> {
  const user = await requireAction("company.take");
  if (!ok(id)) return fail(NOT_FOUND);
  await connectDb();
  const filter = { _id: id, "takers.username": { $ne: user.username }, $expr: { $or: [{ $lte: ["$members", 0] }, { $lt: [{ $size: "$takers" }, "$members"] }] } };
  const result = await CompanyItem.updateOne(filter as never, { $push: { takers: { username: user.username, takenAt: new Date(), status: "taken" } } });
  const task = await CompanyItem.findById(id).select("title takers").lean();
  if (!result.modifiedCount) return fail(task?.takers.some((t) => t.username === user.username) ? "You already took this task." : "All the places on this task are taken.");
  await notifyRole("superadmin", `${user.username} took the company task “${task?.title ?? ""}”.`, "/company-tasks");
  refresh();
  return done("It is yours now. It is also in My projects & tasks.");
}

/** Give a task back, as long as it has not been sent for review. */
export async function releaseCompanyTaskAction(id: string): Promise<ActionState> {
  const user = await requireAction("company.take");
  if (!ok(id)) return fail(NOT_FOUND);
  await connectDb();
  const result = await CompanyItem.updateOne({ _id: id, takers: { $elemMatch: { username: user.username, status: "taken" } } }, { $pull: { takers: { username: user.username } } });
  if (!result.modifiedCount) return fail("A task that is ready for review or Done cannot be given back.");
  refresh();
  return done("Untaken. Someone else can take your place.");
}

/** The person who took the task sends their share for review. */
export async function readyCompanyTaskAction(id: string): Promise<ActionState> {
  const user = await requireAction("company.take");
  if (!ok(id)) return fail(NOT_FOUND);
  await connectDb();
  const result = await CompanyItem.updateOne(
    { _id: id, takers: { $elemMatch: { username: user.username, status: "taken" } } },
    { $set: { "takers.$.status": "completed", "takers.$.completedAt": new Date() } }
  );
  if (!result.modifiedCount) return fail("This task is not waiting on you.");
  const task = await CompanyItem.findById(id).select("title").lean();
  const roles = reviewerRoles(await memberInfo(user.username));
  await Promise.all(roles.map((role) => notifyRole(role, `${user.username} finished the company task “${task?.title ?? ""}”. It is ready for review.`, "/company-tasks")));
  refresh();
  return done("Sent for review.");
}

/** A reviewer marks one person's finished share Done (2 points for them), or sends it back. */
export async function reviewCompanyTaskAction(id: string, member: string, status: "done" | "back"): Promise<ActionState> {
  const user = await requireAction("company.view");
  if (!ok(id) || !member || !["done", "back"].includes(status)) return fail("That move is not allowed.");
  await connectDb();
  if (!canReviewTask(user.role, await memberInfo(member))) return fail("You do not review this person's tasks.");
  const result = status === "done"
    ? await CompanyItem.updateOne({ _id: id, takers: { $elemMatch: { username: member, status: "completed" } } }, { $set: { "takers.$.status": "done", "takers.$.doneAt": new Date() } })
    : await CompanyItem.updateOne({ _id: id, takers: { $elemMatch: { username: member, status: { $in: ["completed", "done"] } } } }, { $set: { "takers.$.status": "taken", "takers.$.completedAt": null, "takers.$.doneAt": null } });
  if (!result.modifiedCount) return fail(status === "done" ? "Only a share that is ready for review can be marked Done." : "Nothing to send back.");
  const task = await CompanyItem.findById(id).select("title").lean();
  await notifyUsers([member], status === "done" ? `${user.username} marked “${task?.title ?? ""}” as Done. You earn 2 points.` : `${user.username} sent “${task?.title ?? ""}” back to you.`, "/company-tasks");
  await writeAudit(user.username, "company.task.status", { title: task?.title ?? "", member, to: status });
  refresh();
  return done(status === "done" ? "Marked Done." : "Sent back.");
}

/** Super Admin or the person's reviewer: take someone off a task that is not Done yet, so their place is open again. */
export async function takeBackCompanyTaskAction(id: string, member: string): Promise<ActionState> {
  const user = await requireAction("company.view");
  if (!ok(id) || !member) return fail(NOT_FOUND);
  await connectDb();
  if (!canReviewTask(user.role, await memberInfo(member))) return fail("You do not manage this person's tasks.");
  const result = await CompanyItem.updateOne({ _id: id, takers: { $elemMatch: { username: member, status: { $ne: "done" } } } }, { $pull: { takers: { username: member } } });
  if (!result.modifiedCount) return fail("A Done task cannot be taken back.");
  const task = await CompanyItem.findById(id).select("title").lean();
  await notifyUsers([member], `${user.username} took “${task?.title ?? ""}” back. Your place is open for someone else.`, "/company-tasks");
  await writeAudit(user.username, "company.task.takeback", { title: task?.title ?? "", from: member });
  refresh();
  return done("Taken back. The place is open again.");
}
