import { todayISO } from "./dates";

/** Office hours are 9:00 AM to 5:30 PM (Sri Lanka time). Arriving up to GRACE_MINUTES after 9:00 (so until 9:30) is on time; after that is late. Leaving more than EARLY_GRACE_MINUTES before 5:30 is early. */
export const WORK_START = "09:00";
export const WORK_END = "17:30";
export const GRACE_MINUTES = 30;
export const EARLY_GRACE_MINUTES = 10;

/** The first day the hours above apply. Earlier days keep the old hours (9:00 AM to 5:00 PM, 10 minutes' grace), so past late and early records do not change. */
export const NEW_HOURS_FROM = "2026-12-18";
const OLD_HOURS = { start: "09:00", end: "17:00", lateGrace: 10, earlyGrace: 10 };
export const hoursOn = (date: string) => (date >= NEW_HOURS_FROM ? { start: WORK_START, end: WORK_END, lateGrace: GRACE_MINUTES, earlyGrace: EARLY_GRACE_MINUTES } : OLD_HOURS);
/** The people who press "Start my day". The Super Admin does not. */
export const ATTENDANCE_ROLES = ["employee", "sales", "pm", "marketing"] as const;

/** The one leave type that always covers the whole day. Every other type is given the hours it covers. */
export const NON_APPROVED_LEAVE = "Non-approved Leave";
export type LeaveSlot = { type: string; fromTime?: string | null; toTime?: string | null } | null;

const toMinutes = (hhmm: string) => { const [h = 0, m = 0] = hhmm.split(":").map(Number); return h * 60 + m; };

/** Minutes since midnight in Sri Lanka time. */
export function clockMinutes(date: Date): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Colombo", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(date);
  return (Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24) * 60 + Number(parts.find((p) => p.type === "minute")?.value ?? 0);
}

/**
 * How late the day was started and how early it was ended, given that day's leave.
 * A Non-approved Leave, or a leave saved without times, covers the whole day. A leave with times moves the start
 * (when it covers the morning) or the end (when it covers the evening); in the middle of the day it changes nothing.
 */
export function dayResult(leave: LeaveSlot, startedAt: Date, endedAt: Date | null): { excused: string; late: number; early: number } {
  const timed = leave && leave.type !== NON_APPROVED_LEAVE && leave.fromTime && leave.toTime;
  if (leave && !timed) return { excused: leave.type, late: 0, early: 0 };
  const hours = hoursOn(todayISO(startedAt));
  let start = toMinutes(hours.start);
  let end = toMinutes(hours.end);
  if (leave && leave.fromTime && leave.toTime) {
    const from = toMinutes(leave.fromTime);
    const to = toMinutes(leave.toTime);
    if (from <= start) start = Math.max(start, to);
    if (to >= end) end = Math.min(end, from);
  }
  return { excused: "", late: Math.max(0, clockMinutes(startedAt) - start), early: endedAt ? Math.max(0, end - clockMinutes(endedAt)) : 0 };
}

/** Saturday and Sunday are company leave. Anyone who works then is listed as weekend work, and never counted late or early. */
export function isWeekend(iso: string): boolean {
  const day = new Date(`${iso}T12:00:00Z`).getUTCDay();
  return day === 0 || day === 6;
}

/** Late means past the start time plus the grace time (9:30). */
export const isLate = (minutes: number, date: string = todayISO()): boolean => minutes > hoursOn(date).lateGrace;

/** Leaving more than EARLY_GRACE_MINUTES before the work end is leaving early. */
export const isEarly = (minutes: number, date: string = todayISO()): boolean => minutes > hoursOn(date).earlyGrace;

/** 392 becomes "6 hr 32 min", 49 becomes "49 min", 120 becomes "2 hr". */
export function duration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
}

/** "17:00" becomes "5:00 PM". */
export function timeLabel(hhmm: string): string {
  const [hour = 0, minute = 0] = hhmm.split(":").map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

/** "9:42 AM" in Sri Lanka time. */
export function clockTime(date: Date): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Colombo", hour: "numeric", minute: "2-digit", hour12: true }).format(date);
}
