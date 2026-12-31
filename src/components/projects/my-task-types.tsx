import Link from "next/link";
import type mongoose from "mongoose";
import { connectDb } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { historyProjectIds } from "@/lib/project-access";
import { typeOfTask } from "@/lib/task-type";
import { trackerTopics } from "@/lib/tracker-topics";
import { workTypeSettings } from "@/lib/work-type-settings";
import { marketingKey, marketingTypeOf, OTHER_WORK, workTypeOf, type WorkType } from "@/lib/work-types";
import { Milestone } from "@/models/milestone";
import { Task } from "@/models/task";
import { TaskTypeChart } from "./task-type-chart";

const pill = "rounded-full border px-3 py-1 text-xs font-bold";
const label = (day: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));

/**
 * The tasks of this login, counted by the kind of work each title says (History projects left out). A task is his when it is given to him,
 * or has no person and he added it or the milestone is his. By default the chart shows one day: the tasks added that day or due that day.
 * `day` is a date, "all" for every day, or empty for today.
 * `types` replaces the marketing types with the ones the Super Admin made (design and video work).
 */
export async function MyTaskTypes({ username, day, types }: { username: string; day?: string; types?: WorkType[] }) {
  await connectDb();
  const today = todayISO();
  const picked = day === "all" ? null : day && /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(Date.parse(day)) ? day : today;
  const [history, milestones] = await Promise.all([historyProjectIds(), Milestone.distinct("_id", { assignees: username }) as Promise<mongoose.Types.ObjectId[]>]);
  const filter: mongoose.QueryFilter<object>[] = [
    { projectId: { $nin: history } },
    { $or: [{ assigneeCode: username }, { assigneeCode: "", $or: [{ createdBy: username }, { milestoneId: { $in: milestones } }] }] },
  ];
  const dayFilter: mongoose.QueryFilter<object>[] = [];
  if (picked) {
    const start = new Date(`${picked}T00:00:00+05:30`);
    dayFilter.push({ $or: [{ createdAt: { $gte: start, $lt: new Date(start.getTime() + 86_400_000) } }, { dueDate: picked }] });
  }
  const mine = await Task.find({ $and: [...filter, ...dayFilter] }).select("title taskType").limit(5000).lean();
  // The Marketing head (MD_ login) creates design and video cards, and account or page set-up cards, for other people and moves them along.
  // Those cards belong to other people, so they are counted for him too, under "Team task updates" or "Social media & Accounts setups", when he created them.
  if (/^MD_/i.test(username)) {
    const forOthers = await Task.find({ $and: [{ projectId: { $nin: history } }, { createdBy: username, assigneeCode: { $nin: [username, ""] } }, ...dayFilter] }).select("title taskType").limit(5000).lean();
    mine.push(...forOthers.filter((t) => ["team", "social"].includes(typeOfTask(t))));
  }
  const { marketing } = await workTypeSettings();
  const kinds: (readonly [string, string])[] = types ? [...types.map((t) => [t.name, t.name] as const), ["other", OTHER_WORK]] : [...marketing.map((t) => [marketingKey(t), t.name] as const), ["other", OTHER_WORK]];
  const kindOf = (t: (typeof mine)[number]) => { if (!types) return marketingTypeOf(t, marketing); const found = workTypeOf(t, types); return found === OTHER_WORK ? "other" : found; };
  const names = new Map<string, string[]>(kinds.map(([id]): [string, string[]] => [id, []]));
  for (const t of mine) names.get(kindOf(t))?.push(t.title);
  const data: { id: string; label: string; value: number; names: string[] }[] = kinds.map(([id, name]) => ({ id, label: name, value: names.get(id)?.length ?? 0, names: (names.get(id) ?? []).slice(0, 4) }));
  // Content Tracker rows given to this login (the Assignee box in the tracker). They are not tasks, so they get a bar of their own.
  // A row is in the chosen day when its post is on that day, it is scheduled for that day, or it was added that day.
  const dayStart = picked ? new Date(`${picked}T00:00:00+05:30`).getTime() : 0;
  const topics = await trackerTopics(username, (post, scheduled, added) => !picked || post === picked || scheduled === picked || (added >= dayStart && added < dayStart + 86_400_000));
  // Content Tracker updates go just before "Others", which stays the last row.
  const tracker = { id: "tracker", label: "Content Tracker updates", value: topics.length, names: topics.slice(0, 4) };
  const othersAt = data.findIndex((d) => d.id === "other");
  if (!types || tracker.value > 0) data.splice(othersAt === -1 ? data.length : othersAt, 0, tracker);
  const checked = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Colombo" }).format(new Date());
  const on = "border-brand-600 bg-brand-600 text-white";
  const off = "border-line bg-white text-ink hover:bg-brand-50";
  // A slightly darker panel behind the white chart card.
  return (
    <div className="mt-2 overflow-hidden rounded-3xl bg-[#dfe3ee] p-3 sm:p-6">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Link prefetch={false} href="/my-projects" className={`${pill} ${picked === today ? on : off}`}>Today</Link>
        <Link prefetch={false} href="/my-projects?day=all" className={`${pill} ${picked === null ? on : off}`}>All days</Link>
        <form method="get" className="flex items-center gap-2">
          <input type="date" name="day" defaultValue={picked ?? ""} max="9999-12-31" aria-label="Pick a day" className="h-8 rounded-lg border border-line bg-white px-2 text-xs font-bold text-ink" />
          <button type="submit" className={`${pill} ${picked && picked !== today ? on : off}`}>Show day</button>
        </form>
      </div>
      <TaskTypeChart title={picked ? `My tasks by type · ${picked === today ? "today" : label(picked)}` : "My tasks by type · all days"} data={data} asOf={checked} />
    </div>
  );
}
