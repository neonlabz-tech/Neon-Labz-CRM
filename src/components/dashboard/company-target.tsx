import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { TargetDatesForm } from "@/components/sales/target-forms";
import { DialogButton } from "@/components/ui/dialog-button";
import { getCurrentUser } from "@/lib/auth";
import { daysUntil } from "@/lib/dates";
import { manualCollected } from "@/lib/manual-sales";
import { formatMoney } from "@/lib/money";
import { teamOnly } from "@/lib/own";
import { can } from "@/lib/permissions";
import { companyGoals } from "@/lib/sales-targets";
import { formatDay } from "@/lib/utils";
import { Payment } from "@/models/payment";
import { Gauge } from "./charts";

/** What was collected between two days: approved payments and direct sales (the Sales Head sees the sales team's payments only). */
async function collectedBetween(username: string, from: string, to: string) {
  const date = { $gte: from, $lte: to };
  const mine = teamOnly(username);
  const [paid, manual] = await Promise.all([
    Payment.aggregate<{ n: number }>([{ $match: { status: "confirmed", date, ...mine } }, { $group: { _id: null, n: { $sum: "$amount" } } }]),
    Object.keys(mine).length ? Promise.resolve(0) : manualCollected(date),
  ]);
  return (paid[0]?.n ?? 0) + manual;
}

const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

/** How much of the time until the deadline is used, and what is needed each month to get there. */
function DeadlineBar({ start, deadline, left }: { start: string; deadline: string; left: number }) {
  const remaining = daysUntil(deadline);
  const total = Math.max(1, daysUntil(deadline) - daysUntil(start));
  const used = Math.min(100, Math.max(0, Math.round((100 * (total - remaining)) / total)));
  const late = remaining < 0 && left > 0;
  const text = remaining < 0 ? `Deadline passed ${days(-remaining)} ago` : remaining === 0 ? "Deadline is today" : `${days(remaining)} left`;
  return (
    <div className="mt-5 border-t border-white/10 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="flex items-center gap-2 font-semibold"><CalendarClock className="h-4 w-4 text-[#FDBA74]" />Deadline: {formatDay(deadline)}</span>
        <span className={`rounded-full px-3 py-1 text-xs font-bold ${late ? "bg-rose-400/20 text-rose-300" : "bg-amber-400/15 text-amber-300"}`}>{text}</span>
      </div>
      <div className="mt-3 h-3 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label="Time used until the deadline" aria-valuenow={used} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full rounded-full ${late ? "bg-rose-500" : "bg-gradient-to-r from-[#F59E0B] to-[#F97316]"}`} style={{ width: `${used}%` }} />
      </div>
      <div className="mt-2 flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-[#9CA3AF]">
        <span>{formatDay(start)}</span>
        <span>{used}% of the time used{left > 0 && remaining > 30 ? ` · about ${formatMoney(Math.ceil(left / (remaining / 30)))} needed each month` : ""}</span>
        <span>{formatDay(deadline)}</span>
      </div>
    </div>
  );
}

/** Company target against what has been collected, on a dark card. With a deadline it counts from the start day to the deadline; without one it follows the chosen period. */
export async function CompanyTarget(period: { collected: number; target: number; note: string }) {
  const [user, goals] = await Promise.all([getCurrentUser(), companyGoals()]);
  const { start, deadline } = goals;
  const timed = Boolean(deadline) && goals.monthlyTarget > 0;
  const target = timed ? goals.monthlyTarget : period.target;
  const collected = timed ? await collectedBetween(user?.username ?? "", start, deadline) : period.collected;
  const note = timed ? `${formatDay(start)} to ${formatDay(deadline)}` : period.note;
  const canEdit = Boolean(user && can(user.role, "sales.deadline")) && goals.monthlyTarget > 0;
  const percent = target ? Math.round((100 * collected) / target) : 0;
  const left = Math.max(0, target - collected);
  return (
    <section className="mb-5 rounded-2xl bg-[#0B1026] p-5 text-white shadow-sm sm:p-6" aria-label="Company target against collected">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#B58CFF]">Company target vs collected</p>
          <p className="mt-1 text-sm text-[#D1D5DB]">{note}</p>
        </div>
        <div className="flex items-center gap-2">
          {canEdit && (
            <DialogButton label={deadline ? "Edit dates" : "Set deadline"} title="Company target dates" subtitle={`Target ${formatMoney(goals.monthlyTarget)}`} headerIcon={<CalendarClock className="h-5 w-5" />} trigger={deadline ? "Edit dates" : "Set deadline"} triggerClass="rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-white hover:bg-white/20">
              <div className="text-ink"><TargetDatesForm start={start} deadline={deadline} /></div>
            </DialogButton>
          )}
          {target > 0 && (
            <span className={`rounded-full px-3 py-1 text-xs font-bold ${percent >= 100 ? "bg-emerald-400/15 text-emerald-300" : "bg-white/10 text-white"}`}>
              {percent >= 100 ? `Target achieved · ${percent}%` : `${percent}%`}
            </span>
          )}
        </div>
      </div>
      {target > 0 ? (
        <>
          <div className="mt-4 grid items-center gap-5 lg:grid-cols-[15rem_1fr]">
          <Gauge value={percent} dark label="of the target collected" />
          <dl className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-4">
            <div><dt className="text-xs text-[#9CA3AF]">Collected</dt><dd className="text-xl font-bold">{formatMoney(collected)}</dd></div>
            <div><dt className="text-xs text-[#9CA3AF]">Company target</dt><dd className="text-xl font-bold">{formatMoney(target)}</dd></div>
            <div><dt className="text-xs text-[#9CA3AF]">{left > 0 ? "Still to collect" : "Above target by"}</dt><dd className="text-xl font-bold">{formatMoney(left > 0 ? left : collected - target)}</dd></div>
          </dl>
          </div>
          {timed && <DeadlineBar start={start} deadline={deadline} left={left} />}
        </>
      ) : (
        <p className="mt-4 text-sm text-[#D1D5DB]">
          No company target is set yet. <Link prefetch={false} href="/sales-settings" className="font-semibold text-[#B58CFF] hover:underline">Set it in Settings</Link>.
        </p>
      )}
    </section>
  );
}
