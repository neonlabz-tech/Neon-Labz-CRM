import Link from "next/link";
import { MyTaskTypes } from "@/components/projects/my-task-types";
import { EmptyState, PageHeader } from "@/components/ui/card";
import { requireAction } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { visibleProjectFilter } from "@/lib/project-access";
import { Milestone } from "@/models/milestone";
import { Project } from "@/models/project";
import { Notice } from "@/models/notice";
import { Task } from "@/models/task";

export const metadata = { title: "My projects" };

export default async function MyProjectsPage() {
  const user = await requireAction("tasks.work");
  await connectDb();
  // An employee sees the projects they are on. A Project Manager or Marketing head sees only the projects where work was given to them,
  // not every project they manage (those are under Projects).
  const mine = user.role === "employee" ? {} : await (async () => {
    const [viaMilestone, viaTask] = await Promise.all([Milestone.distinct("projectId", { assignees: user.username }), Task.distinct("projectId", { assigneeCode: user.username })]);
    return { archived: false, $or: [{ assignees: user.username }, { marketingAssignees: user.username }, { _id: { $in: [...viaMilestone, ...viaTask] } }] };
  })();
  const [projects, unread] = await Promise.all([
    Project.find({ $and: [await visibleProjectFilter(user), mine] }).select("code name clientName dueDate").sort({ createdAt: -1 }).limit(50).lean(),
    // Notifications of each project, shown as a count on its card until the project itself is opened (reading them in the bell does not clear it).
    Notice.aggregate<{ _id: string; n: number }>([{ $match: { to: user.username, projectSeen: false, link: /^\/projects\// } }, { $group: { _id: "$link", n: { $sum: 1 } } }]),
  ]);
  const unreadOf = (code: string) => unread.find((u) => u._id === `/projects/${code}`)?.n ?? 0;

  return (
    <>
      <PageHeader title="My projects" subtitle="Projects you are working on. Open one to add tasks and move them along." />
      {projects.length === 0 ? (
        <EmptyState title="No projects yet" text="Work given to you shows up here." />
      ) : (
        <div className="mb-8 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((p) => (
            <Link prefetch={false} key={p.code} href={`/projects/${p.code}?work=1`} className="relative rounded-2xl border border-line bg-white p-5 hover:border-brand-300">
              {unreadOf(p.code) > 0 && (
                <span className="brand-gradient absolute -right-2 -top-2 grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-xs font-bold text-white shadow" aria-label={`${unreadOf(p.code)} unread notifications`}>{unreadOf(p.code) > 9 ? "9+" : unreadOf(p.code)}</span>
              )}
              <p className="font-semibold">{p.name}</p>
              <p className="text-sm text-muted">{p.code} · {p.clientName}</p>
              {p.dueDate && <p className="mt-2 text-xs text-muted">Due {p.dueDate}</p>}
            </Link>
          ))}
        </div>
      )}
      {user.role === "marketing" && <MyTaskTypes username={user.username} />}
    </>
  );
}
