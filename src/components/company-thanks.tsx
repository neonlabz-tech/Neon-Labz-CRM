import Link from "next/link";
import { Sparkles, Trophy } from "lucide-react";
import { connectDb } from "@/lib/db";
import { ensureCompanyMigrated } from "@/lib/company-migrate";
import { COMPANY_TASK_POINTS } from "@/lib/productivity";
import { CompanyItem } from "@/models/company-item";

/** A thank-you at the top of Productivity: every company task this person finished and was marked Done, with the points it earned. */
export async function CompanyThanks({ username }: { username: string }) {
  await connectDb();
  await ensureCompanyMigrated();
  const rows = await CompanyItem.find({ takers: { $elemMatch: { username, status: "done" } } }).select("title dueDate group takers").sort({ updatedAt: -1 }).limit(50).lean();
  if (rows.length === 0) return null;
  const points = rows.length * COMPANY_TASK_POINTS;
  return (
    <section className="mb-4 overflow-hidden rounded-3xl border border-[#bfe8d6] bg-white shadow-[0_8px_24px_rgba(0,0,0,0.18),0_2px_6px_rgba(0,0,0,0.12)]">
      <header className="flex items-center justify-between gap-2 bg-gradient-to-r from-[#dcf5e9] via-[#f0fbf6] to-white px-3 py-2.5 sm:gap-3 sm:px-5 sm:py-4">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-white text-[#d99a06] shadow-sm ring-1 ring-[#f3e2a6] sm:h-11 sm:w-11 sm:rounded-2xl"><Trophy className="h-4 w-4 sm:h-5 sm:w-5" /></span>
          <div>
            <h2 className="text-sm font-bold leading-tight text-[#0b5d42] sm:text-lg">Thank you! Great work</h2>
            <p className="flex items-center gap-1 text-[11px] font-medium text-[#0b7a55] sm:text-xs"><Sparkles className="hidden h-3.5 w-3.5 sm:block" />{rows.length} company task{rows.length === 1 ? "" : "s"} finished</p>
          </div>
        </div>
        <span className="shrink-0 whitespace-nowrap rounded-full bg-[#fdf3cf] px-2.5 py-0.5 text-xs font-bold text-[#9a6a07] ring-1 ring-[#f3e2a6] sm:px-3 sm:py-1 sm:text-sm">+{points} pts</span>
      </header>
      <ul className="divide-y divide-[#e5f3ec]">
        {rows.map((c) => (
          <li key={String(c._id)} className="flex items-center justify-between gap-2 border-l-4 border-[#10b981] px-3 py-2 text-sm sm:px-5 sm:py-3">
            <div className="min-w-0">
              <p className="truncate text-[13px] font-semibold text-[#0b5d42] sm:text-sm">{c.title}</p>
              <p className="truncate text-[11px] text-muted sm:text-xs">Company task{c.group ? ` · ${c.group}` : ""}{c.dueDate ? ` · due ${c.dueDate}` : ""}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className="hidden rounded-full bg-[#fdf3cf] px-2.5 py-1 text-xs font-bold sm:inline text-[#9a6a07] ring-1 ring-[#f3e2a6]">+{COMPANY_TASK_POINTS} points</span>
              <Link prefetch={false} href="/company-tasks" className="text-xs font-semibold text-brand-700 hover:underline sm:text-sm">Open</Link>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
