import Link from "next/link";
import { Plus } from "lucide-react";
import { PlanBulkUpload } from "@/components/marketing/plan-bulk-upload";
import { PlanList } from "@/components/marketing/plan-list";
import { EmptyState, PageHeader } from "@/components/ui/card";
import { Pagination, SearchBar } from "@/components/ui/list-controls";
import { keepOwn, ownView } from "@/lib/own";
import { requireAction } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { connectDb } from "@/lib/db";
import { historyClientCodes } from "@/lib/project-access";
import { escapeRegex, pageOf, limitOf, skipOf, param, type SearchParams } from "@/lib/pagination";
import { formatDateTime } from "@/lib/utils";
import { MarketingPlan } from "@/models/marketing-plan";
import { Client } from "@/models/client";
import { clientWorkFilter } from "@/lib/work-type";

export const metadata = { title: "Content plans" };

export default async function PlansPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireAction("marketing.view");
  const sp = await searchParams;
  const q = param(sp, "q");
  const page = pageOf(sp);
  const own = ownView(user.role, sp);
  const md = param(sp, "md");
  const keep = { ...keepOwn(own), ...(md ? { md } : {}) };
  const manage = can(user.role, "marketing.manage");
  const rx = q ? new RegExp(escapeRegex(q), "i") : null;
  const filter = { ...(rx ? { $or: [{ title: rx }, { clientName: rx }, { clientCode: rx }] } : {}), ...(own ? { createdBy: user.username } : md ? { createdBy: md } : {}) };

  await connectDb();
  const hidden = await historyClientCodes();
  const shown = { ...filter, clientCode: { $nin: hidden } };
  const [rows, total, clients] = await Promise.all([
    MarketingPlan.find(shown).select("title clientName clientCode startDate endDate updatedAt months.posts.status").sort({ updatedAt: -1 }).skip(skipOf(page)).limit(limitOf(page)).lean(),
    MarketingPlan.countDocuments(shown),
    manage ? Client.find({ ...clientWorkFilter("marketing"), code: { $nin: hidden } }).select("code name").sort({ name: 1 }).limit(500).lean() : Promise.resolve([]),
  ]);

  return (
    <>
      <PageHeader title="Content plans" subtitle="Monthly posting plans for each client.">
        {manage && (
          <div className="flex flex-wrap items-center gap-2">
            <PlanBulkUpload clients={clients.map((c) => ({ code: c.code, name: c.name }))} />
            <Link prefetch={false} href="/marketing/plans/new" className="brand-gradient inline-flex h-11 items-center gap-2 rounded-xl px-5 text-sm font-semibold text-white"><Plus className="h-4 w-4" />New plan</Link>
          </div>
        )}
      </PageHeader>
      <SearchBar q={q} keep={keep} placeholder="Search by title or client" />
      {rows.length === 0 ? <EmptyState title="No content plans yet" text="Create a plan to schedule posts for a client." /> : (
        <PlanList
          manage={manage}
          rows={rows.map((r) => {
            const posts = r.months.flatMap((m) => m.posts);
            return { id: String(r._id), title: r.title, client: `${r.clientName} · ${r.clientCode}`, period: r.startDate ? `${r.startDate} to ${r.endDate || "…"}` : "—", done: posts.filter((p) => p.status === "Completed").length, total: posts.length, updated: formatDateTime(r.updatedAt) };
          })}
        />
      )}
      <Pagination page={page} total={total} query={{ q, ...keep }} />
    </>
  );
}
