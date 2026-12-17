import "server-only";
import mongoose from "mongoose";
import { connectDb } from "@/lib/db";
import { Audit } from "@/models/audit";
import { CompanyItem } from "@/models/company-item";

const STATUS: Record<string, "taken" | "completed" | "done"> = { "not-started": "taken", "in-progress": "taken", completed: "completed", done: "done" };

async function migrate() {
  await connectDb();
  const db = mongoose.connection.db;
  if (!db) return;
  // The old company milestones and tasks stay where they are; each task is copied once into the new shape.
  // Tasks the Super Admin deleted stay deleted. An old task whose title is in the activity log as deleted, and that has no copy left, is erased
  // here, so no server (this one or an older one) can copy it back again. The ones marked removed are skipped.
  const deleted = new Set((await Audit.find({ action: "company.task.deleted" }).select("detail").lean()).map((a) => String((a.detail as { title?: string } | null)?.title ?? "")).filter(Boolean));
  const all = await db.collection("companytasks").find({ milestoneId: { $exists: true }, removed: { $ne: true } }).toArray();
  const have = new Set((await CompanyItem.find({ legacyId: { $in: all.map((t) => t._id) } }).select("legacyId").lean()).map((r) => String(r.legacyId)));
  const gone = all.filter((t) => deleted.has(String(t.title ?? "")) && !have.has(String(t._id)));
  if (gone.length) await db.collection("companytasks").deleteMany({ _id: { $in: gone.map((t) => t._id) } }).catch(() => undefined);
  const goneIds = new Set(gone.map((t) => String(t._id)));
  const old = all.filter((t) => !goneIds.has(String(t._id)));
  if (!old.length) return;
  const fresh = old.filter((t) => !have.has(String(t._id)));
  if (!fresh.length) return;
  const milestones = await db.collection("companymilestones").find({ _id: { $in: [...new Set(fresh.map((t) => t.milestoneId))] } }).toArray();
  const groupOf = new Map(milestones.map((m) => [String(m._id), String(m.title ?? "")]));
  await CompanyItem.insertMany(
    fresh.map((t) => ({
      title: String(t.title ?? ""),
      description: String(t.description ?? ""),
      dueDate: String(t.dueDate ?? ""),
      members: 1,
      group: groupOf.get(String(t.milestoneId)) ?? "",
      createdBy: String(t.createdBy ?? ""),
      legacyId: t._id,
      createdAt: t.createdAt ?? new Date(),
      takers: t.assignee
        ? [{ username: String(t.assignee), takenAt: t.takenAt ?? t.createdAt ?? new Date(), status: STATUS[String(t.status)] ?? "taken", completedAt: t.completedAt ?? null, doneAt: t.doneAt ?? null }]
        : [],
    })),
    { ordered: false }
  ).catch(() => undefined);
}

let running: Promise<void> | null = null;

/** Moves the old company milestone tasks into the new company task shape, once per server start. It never throws and never deletes the old data. */
export function ensureCompanyMigrated(): Promise<void> {
  running ??= migrate().catch(() => { running = null; });
  return running;
}
