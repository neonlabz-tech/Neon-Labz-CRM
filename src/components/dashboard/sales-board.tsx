import Link from "next/link";
import { DataTable } from "@/components/ui/data-table";
import { dateIn, group, groupNamed } from "@/lib/dashboard";
import { todayISO } from "@/lib/dates";
import { manualCollected } from "@/lib/manual-sales";
import { formatMoney } from "@/lib/money";
import { salesLeads, teamOnly } from "@/lib/own";
import { companyGoals, periodTarget } from "@/lib/sales-targets";
import { formatDay } from "@/lib/utils";
import { LEAD_SOURCES, LEAD_STAGES, Lead } from "@/models/lead";
import { Payment } from "@/models/payment";
import { Quotation } from "@/models/quotation";
import { CompanyTarget } from "./company-target";
import { TeamRanking } from "./team-ranking";
import { TopPackages } from "./top-packages";
import { Bars, ChartGrid, Kpis, Panel, Ring, slices, toCounts, withNames } from "./widgets";

type Row = { _id: unknown; n: number };
type NamedRow = Row & { names: string[] };
const FOLLOW_UPS = 10;

/** The Super Admin's "Sales" dashboard and the Sales Head's own: what a salesperson sees on theirs, for the whole sales team together. */
export async function SalesBoard({ username, prefix, note, year, month }: { username: string; prefix: string; note: string; year: string; month: string }) {
  const today = todayISO();
  const dates = dateIn(prefix, "date");
  const team = salesLeads(username);
  // The Sales Head sees the sales team's money only, not the Super Admin's own projects or direct sales.
  const mine = teamOnly(username);
  const head = Object.keys(mine).length > 0;
  const due = { status: { $nin: ["Converted", "Lost"] as ("Converted" | "Lost")[] }, next: { $gt: "", $lte: today }, ...team };
  const [stages, sources, quotes, payments, sales, manual, followUps, dueCount, company] = await Promise.all([
    Lead.aggregate<NamedRow>(groupNamed("status", "business", { ...team, ...dates })),
    Lead.aggregate<Row>(group("source", { ...team, ...dates })),
    Quotation.aggregate<Row & { total: number }>([{ $match: { ...dates, ...mine } }, { $group: { _id: null, n: { $sum: 1 }, total: { $sum: "$total" } } }]),
    Payment.aggregate<NamedRow>(groupNamed("status", "clientName", { ...dates, ...mine })),
    Payment.aggregate<Row>([{ $match: { status: "confirmed", ...dates, ...mine } }, { $group: { _id: null, n: { $sum: "$amount" } } }]),
    head ? Promise.resolve(0) : manualCollected((dates as { date?: unknown }).date),
    Lead.find(due).select("leadId business phone owner next status").sort({ next: 1 }).limit(FOLLOW_UPS).lean(),
    Lead.countDocuments(due),
    companyGoals(),
  ]);
  const stage = toCounts(stages);
  const leads = Object.values(stage).reduce((a, b) => a + b, 0);
  const converted = stage.Converted ?? 0;
  const states = toCounts(payments);
  const collected = (sales[0]?.n ?? 0) + manual;

  return (
    <>
      <CompanyTarget collected={collected} target={periodTarget(company.monthlyTarget, year, month)} note={note} />
      <Kpis items={[
        { label: "Leads", value: leads, hint: note },
        { label: "Converted", value: converted, hint: leads ? `${Math.round((converted / leads) * 100)}% of leads` : undefined },
        { label: "Quotations", value: quotes[0]?.n ?? 0, hint: formatMoney(quotes[0]?.total ?? 0) },
        { label: "Money collected", value: formatMoney(collected), hint: head ? "Approved payments" : "With manual sales" },
        { label: head ? "Waiting for approval" : "Payments to approve", value: states.pending ?? 0, hint: head ? "The Super Admin approves" : note },
        { label: "Follow-ups due", value: dueCount, hint: "Today and overdue" },
      ]} />
      <TeamRanking year={year} month={month} prefix={prefix} />
      <ChartGrid>
        <Ring title="Lead stages" data={withNames(slices(LEAD_STAGES.map((s) => [s, s] as const), stage), stages)} />
        <Ring title="Payments" data={withNames(slices([["pending", "Waiting for approval"], ["confirmed", "Approved"], ["cancelled", "Cancelled"]], states), payments)} />
        <Bars title="Where leads come from" data={slices(LEAD_SOURCES.map((s) => [s, s] as const), toCounts(sources))} />
        <TopPackages prefix={prefix} match={mine} />
      </ChartGrid>
      <Panel title="Follow-ups due" empty={followUps.length ? undefined : "No follow-up is due."}>
        {followUps.length > 0 && (
          <>
            <DataTable
              rows={followUps}
              rowKey={(r) => r.leadId}
              columns={[
                { header: "Lead", cell: (r) => <Link prefetch={false} href={`/leads?q=${encodeURIComponent(r.leadId)}`} className="text-brand-700 hover:underline">{r.business}</Link> },
                { header: "Phone", cell: (r) => r.phone || "—" },
                { header: "Stage", cell: (r) => r.status },
                { header: "Salesperson", cell: (r) => r.owner },
                { header: "Follow-up", cell: (r) => <span className={r.next < today ? "font-semibold text-danger" : ""}>{formatDay(r.next)}{r.next < today ? " · overdue" : ""}</span> },
              ]}
            />
            {dueCount > FOLLOW_UPS && <Link prefetch={false} href={head ? "/leads?fu=overdue" : "/sales-overview"} className="mt-3 inline-block text-sm font-semibold text-brand-700 hover:underline">See all {dueCount}</Link>}
          </>
        )}
      </Panel>
    </>
  );
}
