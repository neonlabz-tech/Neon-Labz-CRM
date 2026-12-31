import { PeriodFilter } from "@/components/finance/period-filter";
import { periodNote } from "@/lib/dashboard";
import { todayISO } from "@/lib/dates";
import { connectDb } from "@/lib/db";
import { MONTHS, readPeriod } from "@/lib/finance";
import { formatMoney } from "@/lib/money";
import { commissionEarned, commissionPaid } from "@/lib/my-sales";
import type { SearchParams } from "@/lib/pagination";
import { SalesBoard } from "./sales-board";

/** The Sales Head's dashboard: their own commission on the team's sales, then the whole team's numbers. */
export async function SalesHeadDashboard({ username, sp }: { username: string; sp: SearchParams }) {
  const { year, month, prefix } = readPeriod(sp, todayISO());
  await connectDb();
  const [earnings, payout] = await Promise.all([commissionEarned([username], prefix), commissionPaid(username, prefix)]);
  const { sales = 0, rate = 0, earned = 0 } = earnings.get(username) ?? {};
  const left = Math.max(0, Math.round((earned - payout.paid) * 100) / 100);
  const note = periodNote(year, month, MONTHS);
  return (
    <>
      <PeriodFilter year={year} month={month} basePath="/dashboard" />
      <section className="mb-5 rounded-2xl border border-[#dcc8fb] bg-[#f1e8ff] p-5 sm:p-6" aria-label="Your commission">
        <p className="text-xs font-semibold uppercase tracking-widest text-[#6420cc]">Your commission · {note}</p>
        <dl className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          <div><dt className="text-xs text-muted">Team&apos;s approved sales</dt><dd className="text-xl font-bold">{formatMoney(sales)}</dd></div>
          <div><dt className="text-xs text-muted">Your percentage</dt><dd className="text-xl font-bold">{rate ? `${rate}%` : "Not set"}</dd></div>
          <div><dt className="text-xs text-muted">You earned</dt><dd className="text-xl font-bold text-success">{formatMoney(earned)}</dd></div>
          <div><dt className="text-xs text-muted">Paid to you</dt><dd className="text-xl font-bold">{formatMoney(payout.paid)}</dd></div>
          <div><dt className="text-xs text-muted">Still to receive</dt><dd className="text-xl font-bold">{formatMoney(left)}</dd></div>
        </dl>
        {!rate && <p className="mt-3 text-xs text-muted">The Super Admin sets your percentage.</p>}
      </section>
      <SalesBoard username={username} prefix={prefix} note={note} year={year} month={month} />
    </>
  );
}
