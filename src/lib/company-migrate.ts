import "server-only";
import mongoose from "mongoose";
import { connectDb } from "@/lib/db";
import { CompanyItem } from "@/models/company-item";

const STATUS: Record<string, "taken" | "completed" | "done"> = { "not-started": "taken", "in-progress": "taken", completed: "completed", done: "done" };

async function migrate() {
  await connectDb();
  const db = mongoose.connection.db;
  if (!db) return;
  // The old company milestones and tasks stay where they are; each task is copied once into the new shape.
  const old = await db.collection("companytasks").find({ milestoneId: { $exists: true } }).toArray();
  if (!old.length) return;
  const have = new Set((await CompanyItem.find({ legacyId: { $in: old.map((t) => t._id) } }).select("legacyId").lean()).map((r) => String(r.legacyId)));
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
