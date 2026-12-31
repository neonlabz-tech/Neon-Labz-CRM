import { ApprovalActions } from "@/components/sales/approval-actions";
import { PdfLink } from "@/components/ui/pdf-link";
import { connectDb } from "@/lib/db";
import { dateIn, group, periodNote, sum } from "@/lib/dashboard";
import { todayISO } from "@/lib/dates";
import { MONTHS, readPeriod } from "@/lib/finance";
import { formatMoney } from "@/lib/money";
import { param, type SearchParams } from "@/lib/pagination";
import { PROJECT_STATUS } from "@/lib/projects";
import { manualCollected } from "@/lib/manual-sales";
import { Department, Employee } from "@/models/hrms";
import { Expense, Payroll, Revenue } from "@/models/finance";
import { Invoice } from "@/models/invoice";
import { LEAD_STAGES, Lead } from "@/models/lead";
import { Package } from "@/models/package";
import { Payment } from "@/models/payment";
import { PasswordReset } from "@/models/password-reset";
import { Project } from "@/models/project";
import { PeriodFilter } from "@/components/finance/period-filter";
import { StaffHoursSwitch } from "./staff-hours-switch";
import { staffHoursOn } from "@/lib/access";
import { WorkByType } from "./work-by-type";
import { CompanyTarget } from "./company-target";
import { TeamRanking } from "./team-ranking";
import { companyGoals, periodTarget } from "@/lib/sales-targets";
import { commissionPayable } from "@/lib/my-sales";
import { TopPackages } from "./top-packages";
import { SalesBoard } from "./sales-board";
import { SpecialSummary } from "./special-summary";
import { Bars, ChartGrid, Kpis, PALETTE, Panel, Ring, slices, Tabs, toCounts, type Slice } from "./widgets";

type Row = { _id: unknown; n: number };
const total = (rows: Row[]) => rows[0]?.n ?? 0;
const named = (counts: [string, number][]): Slice[] => counts.map(([label, value], index) => ({ id: label, label, value, color: PALETTE[index % PALETTE.length]! }));
const STATUS = Object.entries(PROJECT_STATUS) as [string, string][];

export async function AdminDashboard({ username, sp }: { username: string; sp: SearchParams }) {
  const { year, month, prefix } = readPeriod(sp, todayISO());
  const board = param(sp, "board") === "sales" ? "sales" : "company";
  const base = new URLSearchParams(Object.entries(sp).flatMap(([key, value]) => (typeof value === "string" && key !== "board" ? [[key, value]] : [])));
  await connectDb();
  const note = periodNote(year, month, MONTHS);
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-x-4 [&>*]:mb-4">
        <Tabs items={[{ id: "company", label: "Company" }, { id: "sales", label: "Sales" }]} current={board} base={base} />
        <PeriodFilter year={year} month={month} basePath="/dashboard" keep={{ board }} />
      </div>
      <StaffHoursSwitch on={await staffHoursOn()} />
      {board === "sales" ? <SalesBoard username={username} prefix={prefix} note={note} year={year} month={month} /> : <Company prefix={prefix} note={note} year={year} month={month} />}
    </>
  );
}

async function Company({ prefix, note, year, month }: { prefix: string; note: string; year: string; month: string }) {
  const dates = dateIn(prefix, "date");
  const projectMatch = { archived: false, ...dateIn(prefix, "startDate", "dueDate") };
  const [history, waiting, salesRevenue, manualRevenue, manualSales, status, people, packages, perDepartment, departments, stages, payroll, expenses, revenues, confirmed, expenseKinds, salary, requests] = await Promise.all([
    Project.countDocuments({ archived: true }),
    Invoice.find({ approval: "pending" }).select("receiptNo clientName salesOwner amount type date").sort({ createdAt: -1 }).limit(10).lean(),
    Payment.aggregate<Row>(sum("amount", { status: "confirmed", ...dates })),
    Revenue.aggregate<Row>(sum("amount", dates)),
    manualCollected((dates as { date?: unknown }).date),
    Project.aggregate<Row>(group("status", projectMatch)),
    Employee.countDocuments({ status: "Active" }),
    Package.countDocuments({ status: "active" }),
    Employee.aggregate<Row>(group("department", { status: "Active" })),
    Department.find().select("name").sort({ name: 1 }).lean(),
    Lead.aggregate<Row>(group("status", dates)),
    Payroll.countDocuments(dates),
    Expense.countDocuments(dates),
    Revenue.countDocuments(dates),
    Payment.countDocuments({ status: "confirmed", ...dates }),
    Expense.aggregate<Row>([{ $match: dates }, { $group: { _id: "$category", n: { $sum: "$amount" } } }]),
    Payroll.aggregate<Row>([{ $match: { status: "Paid", ...dates } }, { $group: { _id: null, n: { $sum: { $add: ["$base", "$commission"] } } } }]),
    PasswordReset.countDocuments({ purpose: "staff-request", status: "open", expiresAt: { $gt: new Date() } }),
  ]);
  const projectCounts = toCounts(status);
  const projectTotal = Object.values(projectCounts).reduce((a, b) => a + b, 0);
  const departmentCounts = toCounts(perDepartment);
  const expenseRows = [...expenseKinds.map((row) => [String(row._id), row.n] as [string, number]), ...(total(salary) ? [["Salary", total(salary)] as [string, number]] : [])];
  const revenueTotal = total(salesRevenue) + total(manualRevenue) + manualSales;
  const [company, commission] = await Promise.all([companyGoals(), commissionPayable(prefix)]);

  return (
    <>
      <CompanyTarget collected={total(salesRevenue) + manualSales} target={periodTarget(company.monthlyTarget, year, month)} note={note} />
      <Kpis items={[
        { label: "Revenue", value: formatMoney(revenueTotal), hint: note },
        { label: "Projects", value: projectTotal },
        { label: "History projects", value: history, hint: "Moved out of active work" },
        { label: "People", value: people },
        { label: "Packages", value: packages },
        { label: "Total commission payable", value: formatMoney(commission.payable), hint: `Earned ${formatMoney(commission.earned)} · paid ${formatMoney(commission.paid)}` },
        { label: "Password requests", value: requests, hint: "Waiting for you" },
      ]} />
      <TeamRanking year={year} month={month} prefix={prefix} />
      <WorkByType prefix={prefix} note={note} />
      <SpecialSummary />
      <Panel title="Payment approval" empty={waiting.length ? undefined : "No payment is waiting for approval."}>
        {waiting.length > 0 && (
          <ul className="divide-y divide-line">
            {waiting.map((invoice) => (
              <li key={String(invoice._id)} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <strong>{invoice.clientName}</strong>
                  <p className="text-muted">{invoice.type} · {invoice.salesOwner} · {invoice.receiptNo} · {invoice.date}</p>
                </div>
                <b>{formatMoney(invoice.amount)}</b>
                <div className="flex gap-2"><PdfLink kind="receipt" id={String(invoice._id)} label="View" /><ApprovalActions id={String(invoice._id)} client={invoice.clientName} /></div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <ChartGrid cols={3}>
        <Ring title="Project status" data={slices(STATUS, projectCounts)} />
        <Ring title="Sales leads" data={slices(LEAD_STAGES.map((s) => [s, s] as const), toCounts(stages))} />
        <Ring title="People by department" data={departments.map((d, index) => ({ id: String(d._id), label: d.name, value: departmentCounts[String(d._id)] ?? 0, color: PALETTE[index % PALETTE.length]! }))} />
      </ChartGrid>
      <ChartGrid>
        <Bars title="Finance records" data={named([["Payroll", payroll], ["Expenses", expenses], ["Manual revenue entries", revenues], ["Project payments", confirmed]])} />
        <Bars title="Expenses" data={named(expenseRows)} format="money" />
        <TopPackages prefix={prefix} />
      </ChartGrid>
    </>
  );
}
