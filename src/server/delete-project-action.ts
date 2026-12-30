"use server";

import { revalidatePath } from "next/cache";
import { writeAudit } from "@/lib/audit";
import { requireAction } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { done, fail } from "@/lib/form";
import { deleteFromR2 } from "@/lib/r2";
import { ContentItem } from "@/models/content-track";
import { Extension } from "@/models/extension";
import { Issue } from "@/models/issue";
import { Meeting } from "@/models/meeting";
import { Milestone } from "@/models/milestone";
import { Notice } from "@/models/notice";
import { Project } from "@/models/project";
import { DemoVideo, Proposal, Srs } from "@/models/report";
import { Task } from "@/models/task";
import type { ActionState } from "@/types";

/**
 * Deletes a project for good, with everything that belongs to it: milestones, tasks, issues, meetings, reports, content tracking and notifications.
 * Only the Super Admin can, and only for a project already in History, so a running project is never lost with one click. The client and their payments stay.
 */
export async function deleteProjectAction(code: string): Promise<ActionState> {
  const user = await requireAction("projects.manage");
  if (user.role !== "superadmin") return fail("Only the Super Admin can delete a project.");
  await connectDb();
  const project = await Project.findOne({ code: String(code) }).select("code name archived").lean();
  if (!project) return fail("Project not found.");
  if (!project.archived) return fail("Move the project to history first, then delete it.");

  const mine = { projectCode: project.code };
  const [srs, proposals, videos] = await Promise.all([Srs.find(mine).select("pdfUrl").lean(), Proposal.find(mine).select("pdfUrl").lean(), DemoVideo.find(mine).select("pdfUrl").lean()]);
  const [tasks, milestones] = await Promise.all([Task.deleteMany({ projectId: project._id }), Milestone.deleteMany({ projectId: project._id })]);
  await Promise.all([
    Extension.deleteMany(mine), Issue.deleteMany(mine), Meeting.deleteMany(mine), ContentItem.deleteMany(mine),
    Srs.deleteMany(mine), Proposal.deleteMany(mine), DemoVideo.deleteMany(mine),
    // The link itself, or the project with something after it; never another project whose code starts the same.
    Notice.deleteMany({ link: { $regex: `^/projects/${project.code.replace(/[^A-Za-z0-9_-]/g, "")}([/?#]|$)` } }),
  ]);
  await Project.deleteOne({ _id: project._id });
  // A saved PDF that cannot be removed now does not stop the project from being deleted.
  await Promise.allSettled([...srs, ...proposals, ...videos].flatMap((r) => (r.pdfUrl ? [deleteFromR2(r.pdfUrl)] : [])));

  await writeAudit(user.username, "project.deleted", { code: project.code, name: project.name, milestones: milestones.deletedCount, tasks: tasks.deletedCount });
  for (const path of ["/all-projects", "/projects", "/milestones", "/tasks", "/clients", "/dashboard"]) revalidatePath(path);
  return done(`${project.name} deleted, with ${milestones.deletedCount} milestone${milestones.deletedCount === 1 ? "" : "s"} and ${tasks.deletedCount} task${tasks.deletedCount === 1 ? "" : "s"}.`);
}
