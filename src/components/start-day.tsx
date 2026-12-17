import { Coffee, LogOut, Moon, Play, Sun, Timer } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { clockTime, duration, GRACE_MINUTES, isEarly, isLate, isWeekend, timeLabel, WORK_END, WORK_START } from "@/lib/attendance";
import { connectDb } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { Attendance } from "@/models/attendance";
import { endDayAction, startDayAction } from "@/server/attendance-actions";

/** A small stat inside the card: a label over a value. */
function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-24 rounded-xl bg-white/70 px-3 py-2 shadow-sm">
      <p className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</p>
      <p className="text-sm font-bold text-ink">{value}</p>
    </div>
  );
}

/** On the dashboard and Productivity: Start my day in the morning, End my day in the evening, then the times they were pressed. One small lookup a page. */
export async function StartDay({ username }: { username: string }) {
  await connectDb();
  const record = await Attendance.findOne({ username, date: todayISO() }).select("checkedInAt lateMinutes excused endedAt earlyMinutes").lean();
  const ended = record?.endedAt ?? null;
  const weekend = isWeekend(todayISO());
  const worked = record && ended ? Math.max(0, Math.round((new Date(ended).getTime() - new Date(record.checkedInAt).getTime()) / 60000)) : 0;
  const hours = `${timeLabel(WORK_START)} – ${timeLabel(WORK_END)}`;

  // Not started yet: a bold purple call to action.
  if (!record) {
    return (
      <section className="relative mb-4 overflow-hidden rounded-3xl border border-[#dcc8fb] bg-gradient-to-r from-[#f1e8ff] to-[#faf6ff] p-5 shadow-sm sm:p-6">
        <span className="pointer-events-none absolute -right-8 -top-10 h-40 w-40 rounded-full bg-[#dcc8fb]/40" aria-hidden="true" />
        <span className="pointer-events-none absolute -bottom-12 right-24 h-28 w-28 rounded-full bg-[#dcc8fb]/30" aria-hidden="true" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white text-brand-700 shadow-sm"><Sun className="h-6 w-6" /></span>
            <div>
              <p className="text-lg font-bold leading-tight text-[#4a1d96]">{weekend ? "Weekend · company leave" : "Good day! Ready to start?"}</p>
              <p className="mt-0.5 text-sm text-[#6420cc]">
                {weekend ? "Only press the button if you are working today." : `Work is ${hours}. Up to ${GRACE_MINUTES} minutes after the start is on time.`}
              </p>
            </div>
          </div>
          <form action={startDayAction}>
            <Button type="submit" size="md">
              <Play className="h-4 w-4" />{weekend ? "I am working today" : "Start my day"}
            </Button>
          </form>
        </div>
      </section>
    );
  }

  // Working: a fresh green card with the start time and the End my day button.
  if (!ended) {
    return (
      <section className="mb-4 rounded-3xl border border-[#bfe8d6] bg-gradient-to-r from-[#e5f7ef] to-[#f2fbf7] p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <span className="relative grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white text-[#0b7a55] shadow-sm">
              <Timer className="h-6 w-6" />
              <span className="absolute -right-1 -top-1 h-3 w-3 animate-pulse rounded-full bg-[#10b981] ring-2 ring-white" aria-hidden="true" />
            </span>
            <div>
              <p className="text-lg font-bold leading-tight text-[#0b5d42]">{weekend ? "Weekend work in progress" : "Your day is on"}</p>
              <p className="mt-0.5 text-sm text-[#0b7a55]">{weekend ? "Saturday and Sunday are company leave. This is listed as weekend work." : `Work is ${hours}.`}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Fact label="Started" value={clockTime(record.checkedInAt)} />
            {!weekend && (record.excused ? <Badge tone="info">{record.excused}</Badge> : isLate(record.lateMinutes) ? <Badge tone="warning">Late by {duration(record.lateMinutes)}</Badge> : <Badge tone="success">On time</Badge>)}
            <form action={endDayAction}><Button type="submit" variant="outline" className="border-[#bfe8d6]"><LogOut className="h-4 w-4" />End my day</Button></form>
          </div>
        </div>
      </section>
    );
  }

  // Finished: a calm blue summary of the day.
  return (
    <section className="mb-4 rounded-3xl border border-[#c9dcf7] bg-gradient-to-r from-[#e4eefc] to-[#f3f7fe] p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white text-[#1857b8] shadow-sm">{weekend ? <Coffee className="h-6 w-6" /> : <Moon className="h-6 w-6" />}</span>
          <div>
            <p className="text-lg font-bold leading-tight text-[#12427f]">{weekend ? "Weekend work done" : "Day complete. Well done!"}</p>
            <p className="mt-0.5 text-sm text-[#1857b8]">{weekend ? "Listed as weekend work." : `Work is ${hours}.`}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Fact label="Started" value={clockTime(record.checkedInAt)} />
          <Fact label="Ended" value={clockTime(ended)} />
          <Fact label="Worked" value={duration(worked)} />
          {!weekend && (record.excused ? <Badge tone="info">{record.excused}</Badge> : isLate(record.lateMinutes) ? <Badge tone="warning">Late by {duration(record.lateMinutes)}</Badge> : <Badge tone="success">On time</Badge>)}
          {!record.excused && isEarly(record.earlyMinutes) && <Badge tone="warning">Left {duration(record.earlyMinutes)} early</Badge>}
        </div>
      </div>
    </section>
  );
}
