import Link from "next/link";
import { Crown, Percent } from "lucide-react";
import { PeriodFilter } from "@/components/finance/period-filter";
import { HeadRateForm, StaffTargetForm } from "@/components/sales/target-forms";
import { EmptyState, PageHeader } from "@/components/ui/card";
import { DialogButton } from "@/components/ui/dialog-button";
import { Panel } from "@/components/ui/panel";
import { requireAction } from "@/lib/auth";
import { dateIn } from "@/lib/dashboard";
import { todayISO } from "@/lib/dates";
import { connectDb } from "@/lib/db";
import { readPeriod } from "@/lib/finance";
import { commissionEarned } from "@/lib/my-sales";
import { can } from "@/lib/permissions";
import { formatMoney } from "@/lib/money";
import { param, type SearchParams } from "@/lib/pagination";
import { companyGoals, goalsFor, periodTarget } from "@/lib/sales-targets";
import { Lead } from "@/models/lead";
import { Payment } from "@/models/payment";
import { SalesTarget } from "@/models/sales-target";
import { User } from "@/models/user";

export const metadata = { title: "Sales team" };

type Row = { _id: string; n: number };

export default async function SalesTeamPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const viewer = await requireAction("sales.targets");
  const sp = await searchParams;
  const { year, month, prefix } = readPeriod(sp, todayISO());
  const edit = param(sp, "edit").toUpperCase();
  await connectDb();
  const dates = dateIn(prefix, "date");
  const [heads, staff, saved, collected, leads, company] = await Promise.all([
    User.find({ role: "saleshead", active: true }).select("username fullName").sort({ username: 1 }).limit(20).lean(),
    User.find({ role: "sales", active: true }).select("username fullName").sort({ username: 1 }).limit(200).lean(),
    SalesTarget.find().select("username name target rate dailyLeads dailyCalls").lean(),
    Payment.aggregate<Row>([{ $match: { status: "confirmed", ...dates } }, { $group: { _id: "$owner", n: { $sum: "$amount" } } }]),
    Lead.aggregate<Row>([{ $match: dates }, { $group: { _id: "$owner", n: { $sum: 1 } } }]),
    companyGoals(),
  ]);
  const headEarned = await commissionEarned(heads.map((h) => h.username), prefix);
  const setsHeadRate = can(viewer.role, "saleshead.rate");
  const own = new Map(saved.map((s) => [s.username, s]));
  const money = new Map(collected.map((r) => [r._id, r.n]));
  const count = new Map(leads.map((r) => [r._id, r.n]));
  const editing = staff.find((u) => u.username === edit);
  const editingGoals = editing ? await goalsFor(editing.username) : null;

  return (
    <>
      <PageHeader title="Sales team" subtitle="Each person's monthly target, commission rate and daily goals." />
      {editing && editingGoals && (
        <Panel title={`Manage targets · ${editing.username}`} closeHref="/sales-team">
          <StaffTargetForm values={{
            username: editing.username,
            name: own.get(editing.username)?.name || editing.fullName || editing.username,
            target: String(own.get(editing.username)?.target ?? 0),
            rate: String(own.get(editing.username)?.rate ?? company.defaultRate),
            dailyLeads: String(own.get(editing.username)?.dailyLeads ?? company.dailyLeads),
            dailyCalls: String(own.get(editing.username)?.dailyCalls ?? company.dailyCalls),
          }} />
        </Panel>
      )}
      <PeriodFilter basePath="/sales-team" year={year} month={month} />
      {heads.map((head) => {
        const got = headEarned.get(head.username) ?? { sales: 0, rate: 0, earned: 0 };
        const name = head.fullName || head.username;
        return (
          <article key={head.username} className="mb-5 flex flex-wrap items-center gap-x-8 gap-y-4 rounded-2xl border border-[#dcc8fb] bg-[#f1e8ff] p-5">
            <div className="flex min-w-48 flex-1 items-center gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#6420cc] text-white" aria-hidden="true"><Crown className="h-5 w-5" /></span>
              <div className="min-w-0"><p className="truncate font-semibold">{name}</p><p className="text-xs text-muted">Sales Head · {head.username}</p></div>
            </div>
            <div><p className="text-xs text-muted">Team&apos;s approved sales</p><p className="text-lg font-bold">{formatMoney(got.sales)}</p></div>
            <div><p className="text-xs text-muted">Percentage</p><p className="text-lg font-bold">{got.rate ? `${got.rate}%` : "Not set"}</p></div>
            <div><p className="text-xs text-muted">Commission earned</p><p className="text-lg font-bold text-success">{formatMoney(got.earned)}</p></div>
            {setsHeadRate && (
              <DialogButton large variant="primary" label="Set percentage" title="Sales Head percentage" subtitle={`${name} · ${head.username}`} headerIcon={<Percent className="h-5 w-5" />} text="Set percentage" icon={undefined}>
                <HeadRateForm username={head.username} rate={got.rate} />
              </DialogButton>
            )}
          </article>
        );
      })}
      {staff.length === 0 ? <EmptyState title="No sales team yet" text="Add a salesperson in People & logins to set targets." /> : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {await Promise.all(staff.map(async (user) => {
            const goals = await goalsFor(user.username);
            const target = periodTarget(goals.target, year, month);
            const got = money.get(user.username) ?? 0;
            const percent = target ? Math.round((100 * got) / target) : 0;
            const name = own.get(user.username)?.name || user.fullName || user.username;
            return (
              <article key={user.username} className="rounded-2xl border border-line bg-white p-5">
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-50 text-sm font-bold text-brand-700" aria-hidden="true">{name.slice(0, 2).toUpperCase()}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{name}</p>
                    <p className="text-xs text-muted">{user.username}</p>
                  </div>
                  <span className={`text-sm font-bold ${percent >= 100 ? "text-success" : "text-muted"}`}>{percent}%</span>
                </div>
                <p className="mt-4 text-xs text-muted">Confirmed collections</p>
                <p className="text-xl font-bold">{formatMoney(got)}</p>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-brand-50" aria-hidden="true"><div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.min(100, percent)}%` }} /></div>
                <dl className="mt-4 grid grid-cols-3 gap-2 text-xs">
                  <div><dt className="text-muted">Period target</dt><dd className="font-semibold">{formatMoney(target)}</dd></div>
                  <div><dt className="text-muted">Commission rate</dt><dd className="font-semibold">{goals.rate}%</dd></div>
                  <div><dt className="text-muted">Leads</dt><dd className="font-semibold">{count.get(user.username) ?? 0}</dd></div>
                </dl>
                <dl className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-brand-50/60 p-3 text-xs">
                  <div><dt className="text-muted">Commission earned</dt><dd className="text-sm font-bold text-success">{formatMoney((got * goals.rate) / 100)}</dd></div>
                  <div><dt className="text-muted">Full commission at target</dt><dd className="text-sm font-bold">{target ? formatMoney((target * goals.rate) / 100) : "—"}</dd></div>
                </dl>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link prefetch={false} href={`?edit=${user.username}&year=${year || "all"}&month=${month || "all"}`} className="inline-flex h-10 items-center rounded-xl border border-line px-4 text-sm font-semibold text-brand-700 hover:bg-brand-50">Manage targets & rate</Link>
                  <Link prefetch={false} href={`/my-targets?seller=${user.username}`} className="brand-gradient inline-flex h-10 items-center rounded-xl px-4 text-sm font-semibold text-white">Targets & history</Link>
                </div>
              </article>
            );
          }))}
        </div>
      )}
    </>
  );
}
