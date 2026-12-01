import { Sun } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { clockTime, duration, GRACE_MINUTES, isEarly, isLate, isWeekend, timeLabel, WORK_END, WORK_START } from "@/lib/attendance";
import { connectDb } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { Attendance } from "@/models/attendance";
import { endDayAction, startDayAction } from "@/server/attendance-actions";

/** On the dashboard: Start my day in the morning, End my day in the evening, then the times they were pressed. One small lookup a page. */
export async function StartDay({ username }: { username: string }) {
  await connectDb();
  const record = await Attendance.findOne({ username, date: todayISO() }).select("checkedInAt lateMinutes excused endedAt earlyMinutes").lean();
  const ended = record?.endedAt ?? null;
  const weekend = isWeekend(todayISO());
  return weekend ? (
    <Card className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-700"><Sun className="h-5 w-5" /></span>
        {record ? (
          <div>
            <p className="font-semibold">Weekend work · Started at {clockTime(record.checkedInAt)}{ended ? ` · Ended at ${clockTime(ended)}` : ""}</p>
            <p className="text-xs text-muted">Saturday and Sunday are company leave. This is listed as weekend work.</p>
          </div>
        ) : (
          <div>
            <p className="font-semibold">Weekend · company leave</p>
            <p className="text-xs text-muted">Only press the button if you are working today.</p>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {!record && <form action={startDayAction}><Button type="submit" variant="outline">I am working today</Button></form>}
        {record && !ended && <form action={endDayAction}><Button type="submit" variant="outline">End my day</Button></form>}
      </div>
    </Card>
  ) : (
    <Card className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-700"><Sun className="h-5 w-5" /></span>
        {record ? (
          <div>
            <p className="font-semibold">Started at {clockTime(record.checkedInAt)}{ended ? ` · Ended at ${clockTime(ended)}` : ""}</p>
            <p className="text-xs text-muted">Work is {timeLabel(WORK_START)} to {timeLabel(WORK_END)}.</p>
          </div>
        ) : (
          <div>
            <p className="font-semibold">Start your day</p>
            <p className="text-xs text-muted">Work is {timeLabel(WORK_START)} to {timeLabel(WORK_END)}. Up to {GRACE_MINUTES} minutes after the start is on time.</p>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {record && (record.excused ? <Badge tone="info">{record.excused}</Badge>
          : isLate(record.lateMinutes) ? <Badge tone="warning">Late by {duration(record.lateMinutes)}</Badge>
          : <Badge tone="success">On time</Badge>)}
        {record && ended && !record.excused && isEarly(record.earlyMinutes) && <Badge tone="warning">Left {duration(record.earlyMinutes)} early</Badge>}
        {!record && <form action={startDayAction}><Button type="submit">Start my day</Button></form>}
        {record && !ended && <form action={endDayAction}><Button type="submit" variant="outline">End my day</Button></form>}
      </div>
    </Card>
  );
}
