import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { clockTime, dayResult, duration, GRACE_MINUTES, isEarly, isLate, timeLabel, type LeaveSlot, WORK_END, WORK_START } from "@/lib/attendance";
import { connectDb } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { param, type SearchParams } from "@/lib/pagination";
import { Attendance } from "@/models/attendance";
import { Employee, Leave } from "@/models/hrms";

export const metadata = { title: "HR · Late" };

const MONTH = /^\d{4}-\d{2}$/;
const shift = (month: string, by: number) => {
  const [year = 1970, number = 1] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7);
};
const label = (month: string) => new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));

type Row = { username: string; name: string; started: number; lateDays: number; lateMinutes: number; dates: string[]; earlyDays: number; earlyDates: string[] };

export default async function LatePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const current = todayISO().slice(0, 7);
  const asked = param(sp, "month");
  const month = MONTH.test(asked) && asked <= current ? asked : current;
  const from = `${month}-01`;
  const to = `${month}-31`;

  await connectDb();
  const [people, records, leaves] = await Promise.all([
    Employee.find({ status: "Active" }).select("name username").sort({ name: 1 }).limit(500).lean(),
    Attendance.find({ date: { $gte: from, $lte: to } }).select("username date checkedInAt lateMinutes endedAt earlyMinutes").lean(),
    Leave.find({ date: { $gte: from, $lte: to } }).select("employee date type fromTime toTime").lean(),
  ]);

  // A day with any leave record is not counted late (Non-approved Leave already takes points off the score).
  const nameOf = new Map(people.map((p) => [String(p._id), p.username]));
  const leaveOf = new Map<string, LeaveSlot>(leaves.map((l) => [`${nameOf.get(String(l.employee))}|${l.date}`, { type: l.type, fromTime: l.fromTime, toTime: l.toTime }]));
  const rows = new Map<string, Row>(people.map((p) => [p.username, { username: p.username, name: p.name, started: 0, lateDays: 0, lateMinutes: 0, dates: [], earlyDays: 0, earlyDates: [] }]));
  for (const r of records.sort((a, b) => a.date.localeCompare(b.date))) {
    const row = rows.get(r.username);
    if (!row) continue;
    row.started += 1;
    const day = dayResult(leaveOf.get(`${r.username}|${r.date}`) ?? null, r.checkedInAt, r.endedAt ?? null);
    if (isLate(day.late)) {
      row.lateDays += 1;
      row.lateMinutes += day.late;
      row.dates.push(`${r.date.slice(8)} (${clockTime(r.checkedInAt)})`);
    }
    if (r.endedAt && isEarly(day.early)) {
      row.earlyDays += 1;
      row.earlyDates.push(`${r.date.slice(8)} (${clockTime(r.endedAt)})`);
    }
  }
  const list = [...rows.values()].filter((r) => r.started > 0).sort((a, b) => b.lateDays - a.lateDays || b.lateMinutes - a.lateMinutes || a.name.localeCompare(b.name));

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">Work is {timeLabel(WORK_START)} to {timeLabel(WORK_END)}. {GRACE_MINUTES} minutes either side is fine. A day with leave is not counted late or early; a leave with hours moves the start or end.</p>
        <div className="flex items-center gap-1 rounded-xl bg-brand-50 p-1 text-sm font-semibold">
          <Link prefetch={false} href={`?month=${shift(month, -1)}`} className="rounded-lg px-3 py-1.5 text-muted hover:bg-white">‹</Link>
          <span className="px-2 text-brand-700">{label(month)}</span>
          {month < current ? <Link prefetch={false} href={`?month=${shift(month, 1)}`} className="rounded-lg px-3 py-1.5 text-muted hover:bg-white">›</Link> : <span className="px-3 py-1.5 text-line">›</span>}
        </div>
      </div>
      {list.length === 0 ? <EmptyState title="Nobody has started a day yet" text="People appear here once they press Start my day." /> : (
        <DataTable
          rows={list}
          rowKey={(r) => r.username}
          columns={[
            { header: "Employee", cell: (r) => <span><strong>{r.name}</strong><span className="block text-xs font-normal text-muted">{r.username}</span></span> },
            { header: "Days started", cell: (r) => r.started },
            { header: "Late days", cell: (r) => <Badge tone={r.lateDays === 0 ? "success" : r.lateDays >= 3 ? "danger" : "warning"}>{r.lateDays}</Badge> },
            { header: "Late time", cell: (r) => (r.lateMinutes ? duration(r.lateMinutes) : "—") },
            { header: "Late on (day of month)", cell: (r) => (r.dates.length ? r.dates.join(", ") : "—") },
            { header: "Left early", cell: (r) => <Badge tone={r.earlyDays === 0 ? "success" : "warning"}>{r.earlyDays}</Badge> },
            { header: "Left early on", cell: (r) => (r.earlyDates.length ? r.earlyDates.join(", ") : "—") },
          ]}
        />
      )}
    </>
  );
}
