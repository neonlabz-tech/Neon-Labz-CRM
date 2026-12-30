import { Banknote, Users } from "lucide-react";
import Link from "next/link";
import { CategoryForm, RevenueForm } from "@/components/finance/forms";
import { requireAction } from "@/lib/auth";
import { PeriodFilter } from "@/components/finance/period-filter";
import { Badge } from "@/components/ui/badge";
import { EmptyState, Stat } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { Pagination } from "@/components/ui/list-controls";
import { AddLink, Panel } from "@/components/ui/panel";
import { RowActions } from "@/components/ui/row-actions";
import { connectDb } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { CLIENT_PAYMENT, INCOME_CATEGORIES, MONTHS, OTHER_INCOME, dateRange, readPeriod } from "@/lib/finance";
import { formatMoney } from "@/lib/money";
import { pageOf, limitOf, skipOf, param, type SearchParams } from "@/lib/pagination";
import { isId } from "@/lib/project-access";
import { deleteRevenueAction } from "@/server/finance-actions";
import { IncomeCategory, Revenue } from "@/models/finance";
import { ManualSale } from "@/models/manual-sale";
import { UNASSIGNED } from "@/models/manual-sale-values";
import { Payment } from "@/models/payment";
import { User } from "@/models/user";

export const metadata = { title: "Finance · Income" };

type Row = { _id: string; source: "manual" | "sales" | "sale"; category: string; salesPerson: string; date: string; description: string; amount: number };

export default async function RevenuePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireAction("finance.view");
  const sp = await searchParams;
  const period = readPeriod(sp, todayISO());
  const { year, month, prefix, from, to } = period;
  const person = param(sp, "person");
  const page = pageOf(sp);
  const edit = param(sp, "edit");
  const adding = param(sp, "new") === "1";
  const addingCategory = param(sp, "category-new") === "1";
  const category = param(sp, "category");

  await connectDb();
  const custom = (await IncomeCategory.find().select("name").sort({ name: 1 }).lean()).map((c) => c.name);
  const categories = [...INCOME_CATEGORIES, ...custom];
  const people = await User.find({ role: "sales" }).select("username fullName").sort({ username: 1 }).lean();
  const dateMatch = prefix || from || to ? { date: dateRange(period) } : {};
  const personMatch = person ? { salesPerson: person } : {};

  const [result, editing] = await Promise.all([
    Revenue.aggregate<{ rows: Row[]; stats: { total: number; n: number }[] }>([
      { $match: { ...dateMatch, ...personMatch } },
      { $project: { source: { $literal: "manual" }, category: { $cond: [{ $gt: ["$category", ""] }, "$category", OTHER_INCOME] }, salesPerson: 1, date: 1, description: 1, amount: 1 } },
      {
        $unionWith: {
          coll: Payment.collection.name,
          pipeline: [
            { $match: { status: "confirmed", ...dateMatch, ...(person ? { owner: person } : {}) } },
            { $project: { source: { $literal: "sales" }, category: { $literal: CLIENT_PAYMENT }, salesPerson: "$owner", date: 1, description: { $concat: ["$clientName", " · ", "$type"] }, amount: 1 } },
          ],
        },
      },
      {
        // Money collected on confirmed manual sales: one row per receipt (an older sale with no receipt lines counts once, on the sale date).
        $unionWith: {
          coll: ManualSale.collection.name,
          pipeline: [
            { $match: { status: "confirmed", ...(person ? { owner: person } : {}) } },
            { $project: { saleCode: 1, business: 1, owner: 1, lines: { $cond: [{ $gt: [{ $size: { $ifNull: ["$payments", []] } }, 0] }, "$payments", [{ amount: "$collected", date: "$date" }]] } } },
            { $unwind: "$lines" },
            // A sale with nothing collected yet is not income.
            { $match: { "lines.amount": { $gt: 0 } } },
            ...(dateMatch.date ? [{ $match: { "lines.date": dateMatch.date } }] : []),
            { $project: { source: { $literal: "sale" }, category: { $literal: CLIENT_PAYMENT }, salesPerson: { $cond: [{ $eq: ["$owner", UNASSIGNED] }, "", "$owner"] }, date: "$lines.date", description: { $concat: ["$business", " · ", { $ifNull: ["$lines.receiptNo", "$saleCode"] }] }, amount: "$lines.amount" } },
          ],
        },
      },
      ...(category ? [{ $match: { category } }] : []),
      { $sort: { date: -1, _id: -1 } },
      { $facet: { rows: [{ $skip: skipOf(page) }, { $limit: limitOf(page) }], stats: [{ $group: { _id: null, total: { $sum: "$amount" }, n: { $sum: 1 } } }] } },
    ]),
    isId(edit) ? Revenue.findById(edit).lean() : null,
  ]);
  const rows = result[0]?.rows ?? [];
  const total = result[0]?.stats[0]?.total ?? 0;
  const count = result[0]?.stats[0]?.n ?? 0;
  const nameOf = new Map(people.map((p) => [p.username, p.fullName || p.username]));
  const label = from || to ? `${from || "start"} to ${to || "today"}` : `${month ? MONTHS[Number(month) - 1] : "All months"} ${year || "all years"}`;

  return (
    <>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Stat label="Sales persons" value={people.length} icon={<Users className="h-5 w-5" />} />
        <Stat label="Income received" value={formatMoney(total)} hint={label} icon={<Banknote className="h-5 w-5" />} />
        <div className="flex flex-wrap items-center justify-end gap-2 sm:self-center">
          <Link prefetch={false} href="?category-new=1" className="inline-flex h-11 items-center rounded-xl border border-line px-5 text-sm font-semibold hover:bg-brand-50">Add category</Link>
          <AddLink href="?new=1">Add other income</AddLink>
        </div>
      </div>
      {addingCategory && <Panel title="Add income category" closeHref="/finance/revenue"><CategoryForm income /></Panel>}
      {(adding || editing) && (
        <Panel title={editing ? "Edit other income" : "Add other income"} closeHref="/finance/revenue">
          <RevenueForm categories={categories} people={people.map((p) => ({ username: p.username, name: p.fullName || p.username }))} values={editing ? { id: String(editing._id), category: editing.category || OTHER_INCOME, salesPerson: editing.salesPerson, date: editing.date, description: editing.description, amount: String(editing.amount) } : { category: OTHER_INCOME, salesPerson: "", date: todayISO(), description: "", amount: "" }} />
        </Panel>
      )}
      <PeriodFilter basePath="/finance/revenue" year={year} month={month} range={{ from, to }} extras={[
        { name: "category", label: "All categories", value: category, options: [CLIENT_PAYMENT, ...categories].map((c) => ({ value: c, label: c })) },
        { name: "person", label: "All sales persons", value: person, options: people.map((p) => ({ value: p.username, label: `${p.username} · ${p.fullName || ""}` })) },
      ]} />
      {rows.length === 0 ? <EmptyState title="No income for this period" text="Payments from clients and other income appear here once received. Money still to come is under Clients." /> : (
        <DataTable
          rows={rows}
          rowKey={(r) => `${r.source}-${r._id}-${r.description}-${r.date}`}
          columns={[
            { header: "Category", cell: (r) => <Badge tone={r.source === "manual" ? "info" : "brand"}>{r.category}</Badge> },
            { header: "Sales person", cell: (r) => (r.salesPerson ? `${nameOf.get(r.salesPerson) ?? ""} · ${r.salesPerson}` : "—") },
            { header: "Date", cell: (r) => r.date },
            { header: "Description", cell: (r) => r.description },
            { header: "Amount", cell: (r) => formatMoney(r.amount) },
            { header: "Actions", cell: (r) => (r.source === "manual" ? <RowActions id={String(r._id)} editHref={`?edit=${r._id}`} remove={{ action: deleteRevenueAction, title: "Delete this income record?", text: "This cannot be undone." }} /> : "—") },
          ]}
        />
      )}
      <Pagination page={page} total={count} query={{ person, category, year: year || "all", month: month || "all", from, to }} />
    </>
  );
}
