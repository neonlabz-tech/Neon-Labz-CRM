import { unstable_cache } from "next/cache";
import { connectDb } from "@/lib/db";
import { can, type Role } from "@/lib/permissions";
import { CompanyItem } from "@/models/company-item";

/**
 * How many company tasks this person can still take: tasks with a free place that they have not taken yet.
 * It shows as a badge on "Company milestones" and goes away once they take one (or none are left). People who cannot take tasks get 0.
 */
const count = unstable_cache(
  async (username: string) => {
    await connectDb();
    return CompanyItem.countDocuments({
      "takers.username": { $ne: username },
      $expr: { $or: [{ $lte: ["$members", 0] }, { $lt: [{ $size: "$takers" }, "$members"] }] },
    });
  },
  ["company-open-tasks"],
  // Kept for a minute so it never adds a database trip to every page; taking, adding or deleting a company task clears it at once.
  { revalidate: 60, tags: ["company-open-tasks"] }
);

export async function openCompanyTasks(username: string, role: Role): Promise<number> {
  if (!can(role, "company.take")) return 0;
  return count(username);
}
