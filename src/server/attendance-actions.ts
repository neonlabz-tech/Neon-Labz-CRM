"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { ATTENDANCE_ROLES, dayResult, isWeekend } from "@/lib/attendance";
import { connectDb } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { Attendance } from "@/models/attendance";
import { Employee, Leave } from "@/models/hrms";

/** "End my day": saves the time once for today, after the day was started. */
export async function endDayAction() {
  const user = await requireUser();
  if (!(ATTENDANCE_ROLES as readonly string[]).includes(user.role)) return;
  await connectDb();
  const now = new Date();
  const date = todayISO(now);
  const record = await Attendance.findOne({ username: user.username, date, endedAt: null }).select("checkedInAt").lean();
  if (!record) return;
  const profile = await Employee.findOne({ username: user.username }).select("_id").lean();
  const leave = profile ? await Leave.findOne({ employee: profile._id, date }).select("type fromTime toTime").lean() : null;
  await Attendance.updateOne({ username: user.username, date, endedAt: null }, { $set: { endedAt: now, earlyMinutes: isWeekend(date) ? 0 : dayResult(leave, record.checkedInAt, now).early } });
  revalidatePath("/dashboard");
  revalidatePath("/productivity");
}

/** "Start my day": saves the time once for today. Pressing it again changes nothing. */
export async function startDayAction() {
  const user = await requireUser();
  if (!(ATTENDANCE_ROLES as readonly string[]).includes(user.role)) return;
  await connectDb();
  const now = new Date();
  const date = todayISO(now);
  const profile = await Employee.findOne({ username: user.username }).select("_id").lean();
  const leave = profile ? await Leave.findOne({ employee: profile._id, date }).select("type fromTime toTime").lean() : null;
  const result = dayResult(leave, now, null);
  await Attendance.updateOne(
    { username: user.username, date },
    { $setOnInsert: { checkedInAt: now, lateMinutes: isWeekend(date) ? 0 : result.late, excused: isWeekend(date) ? "" : result.excused } },
    { upsert: true }
  );
  revalidatePath("/dashboard");
  revalidatePath("/productivity");
}
