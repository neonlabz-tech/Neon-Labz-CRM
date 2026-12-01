import "server-only";
import { connectDb } from "@/lib/db";
import { CompanyTask } from "@/models/company-task";

export type CompanyWork = { assignee: string; status: string; dueDate: string; completedAt: Date | null; doneAt: Date | null };

/**
 * Company tasks that count for a score between the two moments: finished (Done) in the period, or still open and past their due date.
 * Each Done task earns 1 extra point; days overdue count like a project task's.
 */
export async function companyWork(start: Date, end: Date, today: string): Promise<CompanyWork[]> {
  await connectDb();
  const rows = await CompanyTask.find({
    assignee: { $ne: "" },
    $or: [
      { doneAt: { $gte: start, $lte: end } },
      { completedAt: { $gte: start, $lte: end } },
      { status: { $in: ["not-started", "in-progress"] }, dueDate: { $ne: "", $lt: today } },
    ],
  }).select("assignee status dueDate completedAt doneAt").lean();
  return rows.map((r) => ({ assignee: r.assignee, status: r.status, dueDate: r.dueDate ?? "", completedAt: r.completedAt ?? null, doneAt: r.doneAt ?? null }));
}
