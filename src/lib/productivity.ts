import "server-only";
import { unstable_cache } from "next/cache";
import { addDays, todayISO } from "@/lib/dates";
import { connectDb } from "@/lib/db";
import { activeEmployees, marketingUsernames } from "@/lib/project-access";
import { companyGoals } from "@/lib/sales-targets";
import { companyWork, type CompanyWork } from "@/lib/company-bonus";
import { personalStarts, scoreStartDate, scoreStartTime, type PersonalStarts } from "@/lib/score-start";
import { TYPE_POINTS, typeOfTask } from "@/lib/task-type";
import { Client } from "@/models/client";
import { ContentItem } from "@/models/content-track";
import { MarketingPlan } from "@/models/marketing-plan";
import { Employee, Leave } from "@/models/hrms";
import { ScoreReach } from "@/models/score-reach";
import { Project } from "@/models/project";
import { Task } from "@/models/task";
import { User } from "@/models/user";

export type Team = "software" | "marketing" | "sales";

/** Points taken off the score for each day a task is overdue (a task overdue for 3 days costs 3 points). */
export const OVERDUE_PENALTY = 1;
/** Points taken off the score for each day of non-approved leave. */
export const LEAVE_PENALTY = 2;
export const NON_APPROVED = "Non-approved Leave";
const OPEN = ["not-started", "in-progress"];

/** Points each company task marked Done adds to the score. */
export const COMPANY_TASK_POINTS = 2;

/** The Marketing head earns this for each Team task update he finishes (see isTeamUpdate), up to TEAM_UPDATE_MAX in all. */
export const TEAM_UPDATE_POINTS = 0.5;
const TEAM_UPDATE_MAX = 10;

/** Tasks (or conversions) a person must finish in the period to be eligible for 1st, 2nd or 3rd place. It is the same 30 for every period. */
export const PODIUM_MIN_DONE = 30;
export const podiumMin = (_span?: number) => PODIUM_MIN_DONE;
/** Finished project tasks, converted clients and finished company tasks. */
export const doneCount = (r: { completed: number; converted: number; bonus?: number }) => r.completed + r.converted + Math.round((r.bonus ?? 0) / COMPANY_TASK_POINTS);

/**
 * The Marketing head (MD_ login) mostly moves along design and video cards that other teams make ("Team task updates" in the task types).
 * That is the designers' and video editors' work, not his, so they are not tasks of his: not given, not finished, not toward the 30-task minimum,
 * never late days. Each one he finishes only adds TEAM_UPDATE_POINTS to his score, up to TEAM_UPDATE_MAX, for managing the team.
 */
export const isTeamUpdate = (username: string, task: { title: string; taskType?: string | null }) => /^MD_/i.test(username) && typeOfTask(task) === "team";

/**
 * Numbers the places for people already sorted best first. Only people who finished enough work can take 1st, 2nd or 3rd
 * (the best three of them, in order); everyone else, including other eligible people, follows from 4th in the same order.
 */
export function placeRanks<T extends { completed: number; converted: number; bonus?: number }>(sorted: T[], span: number): (T & { rank: number })[] {
  const min = podiumMin(span);
  const podium = sorted.filter((r) => doneCount(r) >= min).slice(0, 3);
  const rest = sorted.filter((r) => !podium.includes(r));
  return [...podium.map((r, i) => ({ ...r, rank: i + 1 })), ...rest.map((r, i) => ({ ...r, rank: i + 4 }))];
}

/** `bonus`: the points from company tasks finished (COMPANY_TASK_POINTS each). */
export type ScoreInput = { team: Team; assigned: number; overdueDays: number; completed: number; converted: number; nonApproved: number; bonus?: number; teamBonus?: number; assignedW?: number; completedW?: number };

/** A person picked by the Super Admin can have their own start moment, later than the company one: only their work from then on counts. */
export const personalStartOf = (username: string, starts: PersonalStarts) => {
  const own = starts[username];
  return own?.date ? { day: own.date, at: new Date(`${own.date}T${own.time || "00:00"}:00+05:30`) } : null;
};

/** What one task is worth in the score: by its type for the Marketing team, 1 for everyone else. */
export const weightOf = (team: Team, task: { title: string; taskType?: string | null }) => (team === "marketing" ? TYPE_POINTS[typeOfTask(task)] : 1);


/**
 * The days a task was overdue inside from..to: one for each day after its due date, until it was finished
 * (or until today, while it is still to do or in progress). A task finished on its due date was never overdue.
 */
export function overdueDaysOf(t: { status: string; dueDate: string; completedAt?: Date | null; doneAt?: Date | null }, from: string, to: string, today: string): number {
  if (!t.dueDate) return 0;
  const finished = t.status === "completed" || t.status === "waiting" || t.status === "done";
  const finishedAt = t.completedAt ?? t.doneAt ?? null;
  // A task that was finished is not overdue on the day it was finished, only on the days before it. Saturday and Sunday are company leave and never count.
  const stop = finished ? (finishedAt ? addDays(todayISO(finishedAt), -1) : t.dueDate) : today;
  const last = stop < to ? stop : to;
  const dayBefore = addDays(from, -1);
  const first = t.dueDate > dayBefore ? t.dueDate : dayBefore;
  let days = 0;
  for (let day = addDays(first, 1); day <= last; day = addDays(day, 1)) {
    const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
    if (weekday !== 0 && weekday !== 6) days += 1;
  }
  return days;
}

/**
 * One score out of 100 for everyone, so the teams can be ranked together. Nobody scores without work to measure:
 * Software and Marketing need a task assigned in the period (or one that was overdue in it), Sales needs a Monthly conversions target.
 * Software and Marketing: the share of the period's tasks finished, scaled down for a small workload (finishing fewer than PODIUM_MIN_DONE
 * tasks scales the share by finished ÷ PODIUM_MIN_DONE, so 5 of 5 finished is worth much less than 60 of 62), minus 1 point for each day a task was overdue.
 */
export function scoreFor(r: ScoreInput, periodGoal: number): number | null {
  let score: number | null = null;
  if (r.team === "sales") {
    if (periodGoal > 0) score = Math.min(100, (r.converted / periodGoal) * 100);
  } else if (r.assigned >= 1 || r.overdueDays > 0) {
    // The weight of what was finished over the weight of what was given (the plain counts when no weights were collected).
    const given = r.assignedW ?? r.assigned;
    const done = r.completedW ?? r.completed;
    const finished = r.assigned >= 1 && given > 0 ? Math.min(100, (done / given) * 100) : 0;
    // Workload: someone with only a few tasks cannot reach 100. The full share counts from PODIUM_MIN_DONE finished tasks up.
    const workload = Math.min(1, doneCount(r) / PODIUM_MIN_DONE);
    score = finished * workload - OVERDUE_PENALTY * r.overdueDays;
  }
  // Company tasks someone took and finished are extra: COMPANY_TASK_POINTS each, even for a person with no other work to measure.
  if ((r.bonus ?? 0) > 0) score = (score ?? 0) + (r.bonus ?? 0);
  // The Marketing head's small bonus for the Team task updates he finished.
  if ((r.teamBonus ?? 0) > 0) score = (score ?? 0) + Math.min(TEAM_UPDATE_MAX, r.teamBonus ?? 0);
  // Never above 100, even with the company task points.
  return score === null ? null : Math.min(100, Math.max(0, Math.round(score - LEAVE_PENALTY * r.nonApproved)));
}

/** Each company task marked Done earns COMPANY_TASK_POINTS extra points. Finishing one late costs nothing: company tasks never add overdue days. */
export function applyCompanyWork(rows: Map<string, { bonus?: number }>, work: CompanyWork[], from: string, to: string) {
  const start = new Date(`${from}T00:00:00+05:30`);
  const end = new Date(`${to}T23:59:59.999+05:30`);
  for (const w of work) {
    const row = rows.get(w.assignee);
    if (!row) continue;
    if (w.status === "done" && w.doneAt && w.doneAt >= start && w.doneAt <= end) row.bonus = (row.bonus ?? 0) + COMPANY_TASK_POINTS;
  }
}

type Counts = ScoreInput & { username: string; name: string; leave: number; left: number; overdue: number };
export type Standing = Counts & { score: number | null; rank: number | null };

/** Best score first; then more finished or converted, then fewer days of leave, then whoever reached 100 first, then name. */
const orderBy = (reach: Map<string, number>) => (a: Counts & { score: number | null }, b: Counts & { score: number | null }) =>
  (b.score as number) - (a.score as number) ||
  b.completed + b.converted - (a.completed + a.converted) ||
  a.leave - b.leave ||
  (reach.get(a.username) ?? Infinity) - (reach.get(b.username) ?? Infinity) ||
  a.name.localeCompare(b.name);

/**
 * When each person at 100 first got there, to break a tie between people on the same score. With `write` it also records new arrivals and forgets
 * anyone who has dropped below 100. It never throws: if it fails, the tie falls back to the name, so ranking still works.
 */
async function reachTimes(atHundred: string[], write: boolean): Promise<Map<string, number>> {
  try {
    const saved = await ScoreReach.find().lean();
    if (write) {
      const now = new Set(atHundred);
      const stale = saved.filter((r) => !now.has(r.username)).map((r) => r.username);
      const known = new Set(saved.map((r) => r.username));
      const fresh = atHundred.filter((u) => !known.has(u));
      if (stale.length) await ScoreReach.deleteMany({ username: { $in: stale } });
      if (fresh.length) {
        await ScoreReach.insertMany(fresh.map((username) => ({ username, reachedAt: new Date() })), { ordered: false }).catch(() => undefined);
        return new Map((await ScoreReach.find({ username: { $in: atHundred } }).lean()).map((r) => [r.username, r.reachedAt.getTime()]));
      }
      return new Map(saved.filter((r) => now.has(r.username)).map((r) => [r.username, r.reachedAt.getTime()]));
    }
    return new Map(saved.map((r) => [r.username, r.reachedAt.getTime()]));
  } catch {
    return new Map();
  }
}

/** Everyone's counts and score for the dates from..to, ranked across the whole company. */
export async function loadStandings(fromDay: string, to: string, startDate?: string, recordReach = false, startTime?: string, personal?: PersonalStarts): Promise<Standing[]> {
  const today = todayISO();
  // Nothing before the score start date counts: the period begins on that day, and a task due before it is never overdue.
  const first = startDate ?? (await scoreStartDate());
  const ps = personal ?? (await personalStarts());
  const from = first && fromDay < first ? first : fromDay;
  // On the score start day itself, work before the chosen time is left out too.
  const at = from === first ? (startTime ?? (await scoreStartTime())) : "00:00";
  const start = new Date(`${from}T${at}:00+05:30`);
  const end = new Date(`${to}T23:59:59.999+05:30`);
  const inRange = (d: Date | null | undefined) => Boolean(d) && (d as Date) >= start && (d as Date) <= end;
  const span = Math.max(1, Math.round((new Date(`${to}T12:00:00Z`).getTime() - new Date(`${from}T12:00:00Z`).getTime()) / 86400000) + 1);
  // The window that was asked for, before the score start date shortened it: this is what the 30 finished tasks are measured against.
  const asked = Math.max(1, Math.round((new Date(`${to}T12:00:00Z`).getTime() - new Date(`${fromDay}T12:00:00Z`).getTime()) / 86400000) + 1);

  await connectDb();
  const [staff, marketing, salesUsers, goals] = await Promise.all([
    activeEmployees(),
    marketingUsernames(),
    User.find({ role: "sales", active: true }).select("username fullName role").sort({ username: 1 }).lean(),
    companyGoals(),
  ]);
  const people = [...staff, ...salesUsers].map((p) => ({
    username: p.username,
    name: p.fullName || p.username,
    team: (p.role === "sales" ? "sales" : marketing.has(p.username) ? "marketing" : "software") as Team,
  }));
  const taskPeople = people.filter((p) => p.team !== "sales").map((p) => p.username);
  const salesPeople = people.filter((p) => p.team === "sales").map((p) => p.username);

  const [tasks, converted, profiles, leftRows, leftMd, work] = await Promise.all([
    taskPeople.length ? Task.find({
      assigneeCode: { $in: taskPeople },
      $or: [{ createdAt: { $gte: start, $lte: end } }, { completedAt: { $gte: start, $lte: end } }, { doneAt: { $gte: start, $lte: end } }, { status: { $in: OPEN }, dueDate: { $ne: "", $lt: today, ...(first ? { $gte: first } : {}) } }],
    }).select("assigneeCode title taskType status dueDate createdAt completedAt doneAt").lean() : [],
    salesPeople.length ? Client.find({ salesOwner: { $in: salesPeople }, approvedAt: { $gte: start, $lte: end }, stage: { $nin: ["expected", "cancelled"] } }).select("salesOwner").lean() : [],
    Employee.find({ username: { $in: people.map((p) => p.username) } }).select("username").lean(),
    // Tasks still to do or in progress, whenever they were given (a task sent for review is not counted).
    // Counts per person; the titles are only read for the MD_ logins, whose team-update cards are left out of the count.
    taskPeople.length ? Task.aggregate<{ _id: string; n: number }>([{ $match: { assigneeCode: { $in: taskPeople.filter((u) => !/^MD_/i.test(u)) }, status: { $in: OPEN } } }, { $group: { _id: "$assigneeCode", n: { $sum: 1 } } }]) : [],
    taskPeople.some((u) => /^MD_/i.test(u)) ? Task.find({ assigneeCode: { $in: taskPeople.filter((u) => /^MD_/i.test(u)) }, status: { $in: OPEN } }).select("assigneeCode title taskType").lean() : [],
    companyWork(start, end, today),
  ]);
  const usernameOf = new Map(profiles.map((e) => [String(e._id), e.username]));
  const leaves = profiles.length ? await Leave.find({ employee: { $in: profiles.map((e) => e._id) }, date: { $gte: from, $lte: to } }).select("employee type date").lean() : [];

  const rows = new Map<string, Counts>(people.map((p) => [p.username, { username: p.username, name: p.name, team: p.team, assigned: 0, overdue: 0, overdueDays: 0, completed: 0, converted: 0, leave: 0, nonApproved: 0, left: 0, bonus: 0 }]));
  for (const t of tasks) {
    const row = rows.get(t.assigneeCode);
    if (!row) continue;
    const mine = personalStartOf(row.username, ps);
    const after = (d: Date | null | undefined) => !mine || (Boolean(d) && (d as Date) >= mine.at);
    if (isTeamUpdate(t.assigneeCode, t)) {
      // Not his own work: no task given, none finished, never late. Each one finished in the period only earns a small management bonus.
      if ((t.status === "completed" || t.status === "waiting" || t.status === "done") && inRange(t.completedAt ?? t.doneAt) && after(t.completedAt ?? t.doneAt)) row.teamBonus = (row.teamBonus ?? 0) + TEAM_UPDATE_POINTS;
      continue;
    }
    const finished = t.status === "completed" || t.status === "waiting" || t.status === "done";
    const counts = (!first || t.dueDate >= first) && (!mine || t.dueDate >= mine.day);
    const late = counts && OPEN.includes(t.status) && Boolean(t.dueDate) && t.dueDate < today;
    const assignedNow = inRange((t as { createdAt?: Date }).createdAt) && after((t as { createdAt?: Date }).createdAt);
    const doneNow = finished && inRange(t.completedAt ?? t.doneAt) && after(t.completedAt ?? t.doneAt);
    const weight = weightOf(row.team, t);
    if (assignedNow) { row.assigned += 1; row.assignedW = (row.assignedW ?? 0) + weight; }
    if (doneNow) { row.completed += 1; row.completedW = (row.completedW ?? 0) + weight; }
    if (late) row.overdue += 1;
    if (counts) row.overdueDays += overdueDaysOf(t, mine && mine.day > from ? mine.day : from, to, today);
  }
  // Content Tracker rows count too, for the person now picked as Assignee, on the same day the chart uses:
  // the post date, else the schedule date, else the day the row was added. One given task, and one finished task when Publish status is Approved.
  // They are not tasks, so they never have late days.
  if (taskPeople.length) {
    const tracked = await ContentItem.find({ assignee: { $in: taskPeople } }).select("assignee planId slot scheduleDate publishStatus createdAt").limit(5000).lean();
    const planIds = [...new Set(tracked.map((c) => c.planId))];
    const plans = planIds.length ? await MarketingPlan.find({ _id: { $in: planIds } }).select("months.posts.date").lean() : [];
    const monthsOf = new Map(plans.map((p) => [String(p._id), p.months]));
    const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo" });
    for (const c of tracked) {
      const row = rows.get(c.assignee);
      if (!row) continue;
      const [mi, pi] = c.slot.split("-").map(Number);
      const postDay = monthsOf.get(String(c.planId))?.[mi ?? -1]?.posts?.[pi ?? -1]?.date;
      const day = postDay || c.scheduleDate || (c.createdAt ? dayFmt.format(new Date(c.createdAt)) : "");
      if (!day || day < from || day > to) continue;
      const mineDay = personalStartOf(row.username, ps);
      if (mineDay && day < mineDay.day) continue;
      row.assigned += 1;
      row.assignedW = (row.assignedW ?? 0) + 1;
      if (c.publishStatus === "Approved") { row.completed += 1; row.completedW = (row.completedW ?? 0) + 1; }
    }
  }
  applyCompanyWork(rows, work.filter((w) => { const m = personalStartOf(w.assignee, ps); return !m || Boolean(w.doneAt && w.doneAt >= m.at); }), from, to);
  for (const l of leftRows) {
    const row = rows.get(l._id);
    if (row) row.left = l.n;
  }
  for (const l of leftMd) {
    const row = rows.get(l.assigneeCode);
    if (row) row.left += 1;
  }
  for (const c of converted) {
    const row = rows.get(c.salesOwner);
    if (row) row.converted += 1;
  }
  for (const l of leaves) {
    const row = rows.get(usernameOf.get(String(l.employee)) ?? "");
    if (!row) continue;
    const mineLeave = personalStartOf(row.username, ps);
    if (mineLeave && String(l.date) < mineLeave.day) continue;
    row.leave += 1;
    if (l.type === NON_APPROVED) row.nonApproved += 1;
  }

  const periodGoal = (goals.monthlyConversions * span) / 30;
  const scored = [...rows.values()].map((r) => ({ ...r, score: scoreFor(r, periodGoal) }));
  const reach = await reachTimes(scored.filter((r) => r.score === 100).map((r) => r.username), recordReach);
  const ranked = placeRanks(scored.filter((r) => r.score !== null).sort(orderBy(reach)), asked).map((r) => ({ ...r, rank: r.rank as number | null }));
  const unranked = scored.filter((r) => r.score === null).sort((a, b) => a.name.localeCompare(b.name)).map((r) => ({ ...r, rank: null as number | null }));
  return [...ranked, ...unranked];
}

export const STANDINGS_DAYS = 30;

/**
 * The last 30 days' score and place of everyone who has a score. Worked out once and shared by every page for 15 minutes,
 * so showing each person their own place never adds database work to the page they are on.
 */
const standingsFrom = unstable_cache(
  async (startDate: string, startTime: string, personalJson: string) => {
    const today = todayISO();
    const rows = await loadStandings(addDays(today, -(STANDINGS_DAYS - 1)), today, startDate, true, startTime, JSON.parse(personalJson) as PersonalStarts);
    return rows.filter((r) => r.score !== null).map((r) => ({ username: r.username, score: r.score as number, rank: r.rank as number, team: r.team, assigned: r.assigned, completed: r.completed, overdue: r.overdue, overdueDays: r.overdueDays, converted: r.converted, leave: r.leave, nonApproved: r.nonApproved, left: r.left, bonus: r.bonus ?? 0, done: doneCount(r) }));
  },
  // Change the version when what is counted changes, so a saved result of the old count is not reused.
  ["company-standings-30d-v23"],
  { revalidate: 15 * 60 }
);

export type LateTask = { code: string; project: string; title: string; due: string; finished: string | null; days: number; company: boolean };

/**
 * The tasks behind one person's "Overdue days" in the last 30 days: each task that was late, its due date, when it was finished (null while it is still open)
 * and how many days it cost. It uses the same period, start date and day counting as the score, so the days add up to the score's number.
 */
export async function lateTasksOf(username: string): Promise<LateTask[]> {
  const today = todayISO();
  const [first, time, ps] = await Promise.all([scoreStartDate(), scoreStartTime(), personalStarts()]);
  const mine = personalStartOf(username, ps);
  const fromDay = addDays(today, -(STANDINGS_DAYS - 1));
  const from = first && fromDay < first ? first : fromDay;
  const at = from === first ? time : "00:00";
  const start0 = new Date(`${from}T${at}:00+05:30`);
  const start = mine && mine.at > start0 ? mine.at : start0;
  const lo = mine && mine.day > from ? mine.day : from;
  const end = new Date(`${today}T23:59:59.999+05:30`);
  await connectDb();
  const [tasks] = await Promise.all([
    Task.find({
      assigneeCode: username,
      $or: [{ createdAt: { $gte: start, $lte: end } }, { completedAt: { $gte: start, $lte: end } }, { doneAt: { $gte: start, $lte: end } }, { status: { $in: OPEN }, dueDate: { $ne: "", $lt: today, ...(first ? { $gte: first } : {}) } }],
    }).select("assigneeCode code projectId title taskType status dueDate completedAt doneAt").lean(),
  ]);
  const projects = new Map((await Project.find({ _id: { $in: tasks.map((t) => t.projectId) } }).select("code name").lean()).map((p) => [String(p._id), `${p.code} ${p.name}`]));
  const out: LateTask[] = [];
  const add = (title: string, code: string, project: string, t: { status: string; dueDate: string; completedAt?: Date | null; doneAt?: Date | null }, company: boolean) => {
    if (first && t.dueDate < first) return;
    if (mine && t.dueDate < mine.day) return;
    const days = overdueDaysOf(t, lo, today, today);
    if (days < 1) return;
    const finished = t.status === "completed" || t.status === "waiting" || t.status === "done";
    const when = t.completedAt ?? t.doneAt ?? null;
    out.push({ code, project, title, due: t.dueDate, finished: finished && when ? todayISO(when) : null, days, company });
  };
  for (const t of tasks) if (!isTeamUpdate(t.assigneeCode, t)) add(t.title, t.code, projects.get(String(t.projectId)) ?? "", t, false);
  return out.sort((a, b) => b.days - a.days || a.due.localeCompare(b.due));
}

/** The saved standings are kept per score start date, so changing the date shows the new scores at once. */
export async function companyStandings() {
  const [date, time, ps] = await Promise.all([scoreStartDate(), scoreStartTime(), personalStarts()]);
  return standingsFrom(date, time, JSON.stringify(ps));
}
