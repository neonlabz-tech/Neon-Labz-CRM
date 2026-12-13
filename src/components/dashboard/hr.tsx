import { Badge } from "@/components/ui/badge";
import { duration, isLate, isWeekend } from "@/lib/attendance";
import { connectDb } from "@/lib/db";
import { addDays, todayISO } from "@/lib/dates";
import { Attendance } from "@/models/attendance";
import { Activity, Department, Employee, Leave } from "@/models/hrms";
import { Bars, ChartGrid, Hero, Kpis, Panel, PALETTE } from "./widgets";

/** The HR part of an HR login's dashboard: people, who is away, who started today and what is coming up. The employee dashboard follows it. */
export async function HrOverview() {
  const today = todayISO();
  const weekend = isWeekend(today);
  await connectDb();
  const [people, departments, leaveToday, leaveSoon, checkins, activities] = await Promise.all([
    Employee.find().select("username name department status").limit(1000).lean(),
    Department.find().select("name").sort({ name: 1 }).lean(),
    Leave.find({ date: today }).select("employee type fromTime toTime").lean(),
    Leave.find({ date: { $gt: today, $lte: addDays(today, 7) } }).select("employee date type").sort({ date: 1 }).limit(20).lean(),
    Attendance.find({ date: today }).select("username lateMinutes excused").lean(),
    Activity.find({ date: { $gte: today }, status: "Scheduled" }).select("name category date").sort({ date: 1 }).limit(5).lean(),
  ]);

  const active = people.filter((p) => p.status === "Active");
  const activeLogins = new Set(active.map((p) => p.username));
  const nameOf = new Map(people.map((p) => [String(p._id), p.name]));
  const nameByLogin = new Map(people.map((p) => [p.username, p.name]));
  const started = checkins.filter((c) => activeLogins.has(c.username));
  const late = weekend ? [] : started.filter((c) => !c.excused && isLate(c.lateMinutes));

  const perDepartment = new Map<string, number>();
  for (const p of active) perDepartment.set(String(p.department), (perDepartment.get(String(p.department)) ?? 0) + 1);
  const chart = departments.map((d, index) => ({ id: String(d._id), label: d.name, value: perDepartment.get(String(d._id)) ?? 0, color: PALETTE[index % PALETTE.length]! }));

  return (
    <>
      <Hero kicker="HR" title="People today" note="Headcount, leave, attendance and upcoming activities." badge={today} />
      <Kpis items={[
        { label: "Active employees", value: active.length },
        { label: "Started today", value: started.length, hint: weekend ? "Weekend" : `of ${active.length}` },
        { label: "Late today", value: late.length },
        { label: "On leave today", value: leaveToday.length },
      ]} />
      <ChartGrid>
        <div className="flex flex-col [&>*]:mb-0 [&>*]:flex-1"><Bars title="Employees by department" data={chart} empty="Add departments and employees in HRM first." /></div>
        <div className="flex flex-col [&>*]:mb-0 [&>*]:flex-1">
          <Panel title="Late arrivals today" empty={weekend ? "Weekend: nobody is counted late." : "Nobody has been late today."}>
            {late.length > 0 && (
              <ul className="divide-y divide-line">
                {late.map((c) => (
                  <li key={c.username} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                    <span><strong>{nameByLogin.get(c.username) ?? c.username}</strong><span className="text-muted"> · {c.username}</span></span>
                    <Badge tone="warning">Late by {duration(c.lateMinutes)}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </ChartGrid>
      <ChartGrid>
        <div className="flex flex-col [&>*]:mb-0 [&>*]:flex-1">
          <Panel title="On leave today" empty="Nobody is on leave today.">
            {leaveToday.length > 0 && (
              <ul className="divide-y divide-line">
                {leaveToday.map((l) => (
                  <li key={String(l._id)} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                    <strong>{nameOf.get(String(l.employee)) ?? "Unknown"}</strong>
                    <Badge tone="info">{l.type}{l.fromTime && l.toTime ? ` · ${l.fromTime}-${l.toTime}` : ""}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
        <div className="flex flex-col [&>*]:mb-0 [&>*]:flex-1">
          <Panel title="Leave in the next 7 days" empty="No leave is planned in the next 7 days.">
            {leaveSoon.length > 0 && (
              <ul className="divide-y divide-line">
                {leaveSoon.map((l) => (
                  <li key={String(l._id)} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                    <span><strong>{nameOf.get(String(l.employee)) ?? "Unknown"}</strong><span className="text-muted"> · {l.date}</span></span>
                    <Badge tone="info">{l.type}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </ChartGrid>
      <Panel title="Upcoming activities" empty="No activities are scheduled.">
        {activities.length > 0 && (
          <ul className="divide-y divide-line">
            {activities.map((a) => (
              <li key={String(a._id)} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <span><strong>{a.name}</strong><span className="text-muted"> · {a.date}</span></span>
                <Badge tone="brand">{a.category}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
