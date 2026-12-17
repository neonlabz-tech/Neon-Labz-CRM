import "server-only";
import { connectDb } from "@/lib/db";
import { ensureCompanyMigrated } from "@/lib/company-migrate";
import { CompanyItem } from "@/models/company-item";

export type CompanyWork = { title: string; assignee: string; status: string; dueDate: string; completedAt: Date | null; doneAt: Date | null };

/**
 * Each person's share of a company task that counts for a score between the two moments: marked Done in the period, or still being worked on past the due date.
 * Each Done share earns 2 extra points; days overdue count like a project task's. The status uses the project task words so the score code is shared.
 */
export async function companyWork(start: Date, end: Date, today: string): Promise<CompanyWork[]> {
  await ensureCompanyMigrated();
  await connectDb();
  const rows = await CompanyItem.find({
    $or: [
      { takers: { $elemMatch: { doneAt: { $gte: start, $lte: end } } } },
      { takers: { $elemMatch: { completedAt: { $gte: start, $lte: end } } } },
      { dueDate: { $ne: "", $lt: today }, "takers.status": "taken" },
    ],
  }).select("title dueDate takers").lean();
  const within = (d: Date | null | undefined) => Boolean(d) && (d as Date) >= start && (d as Date) <= end;
  const out: CompanyWork[] = [];
  for (const r of rows) {
    for (const t of r.takers) {
      const late = t.status === "taken" && Boolean(r.dueDate) && (r.dueDate as string) < today;
      if (!within(t.doneAt) && !within(t.completedAt) && !late) continue;
      out.push({ title: r.title, assignee: t.username, status: t.status === "taken" ? "in-progress" : t.status, dueDate: r.dueDate ?? "", completedAt: t.completedAt ?? null, doneAt: t.doneAt ?? null });
    }
  }
  return out;
}
