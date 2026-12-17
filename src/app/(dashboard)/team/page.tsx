import { AccessBar } from "@/components/projects/access-bar";
import { TeamTable, type TeamRow } from "@/components/projects/team-table";
import { EmptyState, PageHeader } from "@/components/ui/card";
import { requireAction } from "@/lib/auth";
import { addDays, todayISO } from "@/lib/dates";
import { connectDb } from "@/lib/db";
import { param, type SearchParams } from "@/lib/pagination";
import { scopedProjects, activeEmployees, hiddenWorkFor, isMarketingAccount, marketingUsernames, ownOnlyClientCodes, otherUsernames, visibleProjectFilter } from "@/lib/project-access";
import { TASK_STATUS } from "@/lib/projects";
import { Project } from "@/models/project";
import { Task } from "@/models/task";
import { User } from "@/models/user";

export const metadata = { title: "Team" };

const OPEN = ["not-started", "in-progress"];
const REVIEW = ["completed", "waiting"];
const tone = (status: string) => (status === "done" ? "success" : status === "completed" || status === "waiting" ? "info" : status === "in-progress" ? "warning" : "brand");
const ORDER: Record<string, number> = { "in-progress": 0, "not-started": 1, completed: 2, waiting: 3, done: 4 };

/** Everyone a Project Manager (or Marketing head) monitors, and what each of them is working on. The Super Admin sees it in the PM View and the MD View. */
export default async function TeamPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireAction("team.monitor");
  const sp = await searchParams;
  const admin = user.role === "superadmin";
  const pm = param(sp, "pm");
  const marketingLens = user.role === "marketing" || (admin && isMarketingAccount(pm));
  const today = todayISO();
  const since = new Date(`${addDays(today, -29)}T00:00:00+05:30`);

  await connectDb();
  const [people, marketingSet, others, hidden, accounts, projects] = await Promise.all([
    activeEmployees(user.role),
    marketingUsernames(),
    otherUsernames(),
    // A Project Manager or Marketing head never sees the Other team's work.
    hiddenWorkFor(user.role),
    admin ? User.find({ role: { $in: ["pm", "marketing"] } }).select("username fullName").sort({ username: 1 }).lean() : [],
    visibleProjectFilter(user).then(async (visible) => Project.find({ $and: [{ archived: false }, visible, ...(admin && pm ? [(await scopedProjects(pm)), { clientCode: { $nin: await ownOnlyClientCodes() } }] : [])] }).select("code name").lean()),
  ]);
  // Software people for a Project Manager, marketing people for a Marketing head. The Super Admin also sees the Other team, in both.
  const members = people.filter((p) => {
    if (p.role !== "employee") return false;
    if (others.has(p.username)) return admin;
    return marketingLens ? marketingSet.has(p.username) : !marketingSet.has(p.username);
  });
  const projectOf = new Map(projects.map((p) => [String(p._id), p]));
  const usernames = members.map((m) => m.username);

  const tasks = usernames.length && projects.length
    ? await Task.find({
        assigneeCode: { $in: usernames },
        projectId: { $in: projects.map((p) => p._id) },
        ...(hidden.milestones.length ? { milestoneId: { $nin: hidden.milestones } } : {}),
        $or: [{ status: { $in: [...OPEN, ...REVIEW] } }, { status: "done", $or: [{ doneAt: { $gte: since } }, { completedAt: { $gte: since } }] }],
      }).select("code title status dueDate projectId assigneeCode").limit(3000).lean()
    : [];

  const rows: TeamRow[] = members.map((m) => {
    const mine = tasks.filter((t) => t.assigneeCode === m.username).sort((a, b) => (ORDER[a.status] ?? 9) - (ORDER[b.status] ?? 9) || (a.dueDate || "9999").localeCompare(b.dueDate || "9999"));
    const late = (t: { status: string; dueDate?: string | null }) => OPEN.includes(t.status) && Boolean(t.dueDate) && (t.dueDate as string) < today;
    return {
      username: m.username,
      name: m.fullName || m.username,
      other: others.has(m.username),
      todo: mine.filter((t) => t.status === "not-started").length,
      doing: mine.filter((t) => t.status === "in-progress").length,
      review: mine.filter((t) => REVIEW.includes(t.status)).length,
      overdue: mine.filter(late).length,
      done: mine.filter((t) => t.status === "done").length,
      progress: mine.length ? Math.round((mine.filter((t) => t.status === "done" || REVIEW.includes(t.status)).length / mine.length) * 100) : 0,
      items: mine.map((t) => ({ code: t.code, title: t.title, project: projectOf.get(String(t.projectId))?.name ?? "", projectCode: projectOf.get(String(t.projectId))?.code ?? "", statusLabel: TASK_STATUS[t.status as keyof typeof TASK_STATUS] ?? t.status, tone: tone(t.status), dueDate: t.dueDate ?? "", late: late(t) })),
    };
  });

  return (
    <>
      <PageHeader title="Team" subtitle="The people you monitor. Open a person to see what they are working on." />
      {admin && <AccessBar own={false} editable pm={pm} path="/team" accounts={accounts.map((a) => ({ username: a.username, label: a.fullName ? `${a.fullName} (${a.username})` : a.username }))} />}
      {rows.length === 0 ? <EmptyState title="No team members yet" text="Employees appear here once they are added to the team." /> : <TeamTable rows={rows} />}
    </>
  );
}
