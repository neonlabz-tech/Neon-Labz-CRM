import { Banknote, Hourglass, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PeriodFilter } from "@/components/finance/period-filter";
import { Badge } from "@/components/ui/badge";
import { Card, ColorCard } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { requireAction } from "@/lib/auth";
import { todayISO } from "@/lib/dates";
import { connectDb } from "@/lib/db";
import { MONTHS, dateRange, monthLabel, readPeriod } from "@/lib/finance";
import { clientBook, moneyFor, recentMonths } from "@/lib/finance-book";
import { formatMoney } from "@/lib/money";
import type { SearchParams } from "@/lib/pagination";
import { formatDay } from "@/lib/utils";
import { can } from "@/lib/permissions";

export const metadata = { title: "Finance" };

const SHOWN = 6;

export default async function FinanceOverviewPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireAction("payroll.manage");
  // An HR login has no overview: it opens on Salaries.
  if (!can(user.role, "finance.view")) redirect("/finance/payroll");
  const today = todayISO();
  const period = readPeriod(await searchParams, today);
  const { year, month, prefix, from, to } = period;

  await connectDb();
  const [money, book, months] = await Promise.all([moneyFor(prefix || from || to ? dateRange(period) : undefined), clientBook(today), recentMonths(today)]);
  const open = book.filter((r) => r.status !== "cancelled" && r.balance > 0);
  const expected = open.filter((r) => r.paid === 0);
  const owing = open.filter((r) => r.paid > 0);
  const sum = (rows: typeof open) => rows.reduce((s, r) => s + r.balance, 0);
  // The late ones first, then by month; a client with no month is last.
  const coming = [...expected].sort((a, b) => (a.expectedMonth || "9999").localeCompare(b.expectedMonth || "9999"));
  const biggest = [...owing].sort((a, b) => Number(b.late) - Number(a.late) || b.balance - a.balance);
  const label = from || to ? `${from || "start"} to ${to || "today"}` : year ? `${month ? `${MONTHS[Number(month) - 1]} ` : ""}${year}` : "All time";
  const loss = money.profit < 0;

  const list = (rows: typeof open, empty: string, href: string, note: (r: (typeof open)[number]) => React.ReactNode) => rows.length === 0 ? <p className="py-6 text-center text-sm text-muted">{empty}</p> : (
    <>
      <ul className="divide-y divide-line text-sm">
        {rows.slice(0, SHOWN).map((r) => (
          <li key={r.key} className="flex items-center justify-between gap-3 py-2.5">
            <span className="min-w-0"><span className="block truncate font-semibold">{r.name}</span><span className="text-xs text-muted">{note(r)}</span></span>
            <strong className="shrink-0">{formatMoney(r.balance)}</strong>
          </li>
        ))}
      </ul>
      <Link prefetch={false} href={href} className="mt-2 inline-block text-sm font-semibold text-brand-700 hover:underline">{rows.length > SHOWN ? `See all ${rows.length}` : "Open in Clients"}</Link>
    </>
  );

  return (
    <>
      <PeriodFilter basePath="/finance" year={year} month={month} range={{ from, to }} />
      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <ColorCard tone={3} label="Money received" value={formatMoney(money.received)} hint={label} icon={<Banknote />} />
        <ColorCard tone={5} label="Money spent" value={formatMoney(money.spent)} hint={`${label}, with salaries`} icon={<Wallet />} />
        <ColorCard tone={loss ? 2 : 4} label={loss ? "Loss" : "Profit"} value={formatMoney(Math.abs(money.profit))} hint="Received minus spent" icon={loss ? <TrendingDown /> : <TrendingUp />} />
        <ColorCard tone={0} label="Still to come" value={formatMoney(sum(open))} hint="All unpaid balances today, not counted as income" icon={<Hourglass />} />
      </div>
      <div className="mb-5 grid items-start gap-4 lg:grid-cols-2">
        <Card>
          <div className="mb-1 flex items-center justify-between gap-3"><h2 className="font-semibold">Not paid yet</h2><strong className="text-sm">{formatMoney(sum(expected))}</strong></div>
          <p className="text-xs text-muted">Clients whose first payment has not come in.</p>
          {list(coming, "Every client has paid something.", "/finance/clients?show=expected", (r) => r.waiting > 0 ? "Payment waiting for approval" : r.late ? <Badge tone="danger">Late · {monthLabel(r.expectedMonth)}</Badge> : r.expectedMonth ? `Expected in ${monthLabel(r.expectedMonth)}` : "No month set")}
        </Card>
        <Card>
          <div className="mb-1 flex items-center justify-between gap-3"><h2 className="font-semibold">Part paid</h2><strong className="text-sm">{formatMoney(sum(owing))}</strong></div>
          <p className="text-xs text-muted">Clients who paid some of the price and still owe the rest.</p>
          {list(biggest, "No balances left.", "/finance/clients?show=owing", (r) => <>{formatMoney(r.paid)} paid of {formatMoney(r.price)}{r.next && (r.late ? <> · <Badge tone="danger">Late · {formatDay(r.next.dueDate)}</Badge></> : ` · next ${formatDay(r.next.dueDate)}`)}</>)}
        </Card>
      </div>
      <h2 className="mb-2 font-semibold">Last 6 months</h2>
      <DataTable
        rows={months}
        rowKey={(r) => r.month}
        compact
        columns={[
          { header: "Month", cell: (r) => monthLabel(r.month) },
          { header: "Received", cell: (r) => formatMoney(r.received) },
          { header: "Spent", cell: (r) => formatMoney(r.spent) },
          { header: "Profit or loss", cell: (r) => <strong className={r.profit < 0 ? "text-danger" : r.profit > 0 ? "text-success" : ""}>{formatMoney(r.profit)}</strong> },
        ]}
      />
    </>
  );
}
