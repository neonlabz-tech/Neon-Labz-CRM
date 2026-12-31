import "server-only";
import { unstable_cache } from "next/cache";
import { connectDb } from "@/lib/db";
import { addDays, todayISO } from "@/lib/dates";
import { companyStandings, isTeamUpdate, loadStandings } from "@/lib/productivity";
import { DEFAULT_LEVELS, RACE_WORTH, type Level } from "@/lib/race-levels";
import { scoreStartDate } from "@/lib/score-start";
import { AwardMonth } from "@/models/award-month";
import { Client } from "@/models/client";
import { CompanyItem } from "@/models/company-item";
import { ContentItem } from "@/models/content-track";
import { RaceSetting } from "@/models/race-setting";
import { Task } from "@/models/task";
import { User } from "@/models/user";

export type Racer = { username: string; name: string; sales: boolean; tasks: number; projects: number; company: number; clients: number; total: number };

/** The levels and the first day that counts. Until they are saved, the race starts on the day the scores start. */
export async function raceSettings(): Promise<{ start: string; levels: Level[] }> {
  await connectDb();
  const saved = await RaceSetting.findOne({ key: "race" }).select("start levels").lean();
  const levels = (saved?.levels ?? []).map((l) => ({ name: l.name, need: l.need }));
  return { start: saved ? saved.start : await scoreStartDate(), levels: levels.length ? levels : DEFAULT_LEVELS };
}

/** What everyone finished since the start day, most first. Counted once and shared by everybody for a minute. */
export const racers = unstable_cache(
  async (start: string): Promise<Racer[]> => {
    await connectDb();
    const from = start ? new Date(`${start}T00:00:00+05:30`) : null;
    const counts = (d: Date | null | undefined) => !from || Boolean(d && d >= from);
    const people = await User.find({ active: true, role: { $ne: "superadmin" } }).select("username fullName role").sort({ username: 1 }).limit(500).lean();
    const logins = people.map((p) => p.username);
    const [tasks, content, items, clients] = await Promise.all([
      Task.find({ assigneeCode: { $in: logins }, status: { $in: ["completed", "waiting", "done"] } }).select("assigneeCode title taskType projectId completedAt doneAt").lean(),
      ContentItem.find({ assignee: { $in: logins }, publishStatus: "Approved" }).select("assignee projectCode scheduleDate createdAt").lean(),
      CompanyItem.find({ "takers.status": "done" }).select("takers").lean(),
      Client.find({ salesOwner: { $in: logins }, approvedAt: { $ne: null }, stage: { $nin: ["expected", "cancelled"] } }).select("salesOwner approvedAt").lean(),
    ]);
    const rows = new Map(people.map((p) => [p.username, { username: p.username, name: p.fullName || p.username, sales: p.role === "sales" || p.role === "saleshead", tasks: 0, projects: new Set<string>(), company: 0, clients: 0 }]));
    for (const t of tasks) {
      const row = rows.get(t.assigneeCode);
      // The Marketing head only moves the design and video team's cards along; those are not his work (see isTeamUpdate).
      if (!row || isTeamUpdate(t.assigneeCode, t) || !counts(t.completedAt ?? t.doneAt)) continue;
      row.tasks += 1;
      row.projects.add(String(t.projectId));
    }
    for (const c of content) {
      const row = rows.get(c.assignee);
      const day = c.scheduleDate || todayISO(c.createdAt);
      if (!row || (start && day < start)) continue;
      row.tasks += 1;
    }
    for (const item of items) for (const t of item.takers) if (t.status === "done" && counts(t.doneAt)) { const row = rows.get(t.username); if (row) row.company += 1; }
    for (const c of clients) { const row = rows.get(c.salesOwner); if (row && counts(c.approvedAt)) row.clients += 1; }
    return [...rows.values()]
      .map((r) => ({ ...r, projects: r.projects.size, total: r.tasks * RACE_WORTH.task + r.company * RACE_WORTH.company + r.clients * RACE_WORTH.client }))
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  },
  ["contribution-race-v1"],
  { revalidate: 60, tags: ["contribution-race"] }
);

const winnerOf = unstable_cache(
  async (month: string) => {
    const rows = await loadStandings(`${month}-01`, addDays(`${addDays(`${month}-01`, 32).slice(0, 7)}-01`, -1));
    const first = rows.find((r) => r.rank === 1);
    return first ? { username: first.username, name: first.name } : null;
  },
  ["employee-of-the-month-v1"],
  { revalidate: 60 * 60 }
);

/** The month that finished last, as YYYY-MM. */
export const lastMonth = () => addDays(`${todayISO().slice(0, 7)}-01`, -1).slice(0, 7);

/** 1st place of last month's Productivity ranking, or null when nobody finished enough work to take it. The first winner found is saved and stays. */
export async function employeeOfTheMonth(): Promise<{ month: string; winner: { username: string; name: string } | null }> {
  const month = lastMonth();
  await connectDb();
  const saved = await AwardMonth.findOne({ month }).select("username name").lean();
  if (saved) return { month, winner: saved.username ? { username: saved.username, name: saved.name } : null };
  const winner = await winnerOf(month);
  if (winner) await AwardMonth.updateOne({ month }, { $setOnInsert: winner }, { upsert: true }).catch(() => undefined);
  return { month, winner };
}

/** The months this person was Employee of the Month, latest first. */
export async function monthsWon(username: string): Promise<string[]> {
  await connectDb();
  return (await AwardMonth.find({ username }).select("month").sort({ month: -1 }).lean()).map((a) => a.month);
}

/** Whether this person is 1st in the ranking right now (the last 30 days). */
export async function isFirstNow(username: string): Promise<boolean> {
  return (await companyStandings()).some((r) => r.username === username && r.rank === 1);
}
