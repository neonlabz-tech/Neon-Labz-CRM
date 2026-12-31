import Link from "next/link";
import { AutoRefresh } from "@/components/auto-refresh";
import { DialogButton } from "@/components/ui/dialog-button";
import { formatDateTime } from "@/lib/utils";
import { MyTaskTypes } from "@/components/projects/my-task-types";
import { EmptyState, PageHeader } from "@/components/ui/card";
import { requireAction } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { otherUsernames } from "@/lib/project-access";
import { workTypeSettings } from "@/lib/work-type-settings";
import { myProjectsFor, newWorkByProject } from "@/lib/my-projects";
import { SpecialClient } from "@/models/special";

export const metadata = { title: "My projects" };

export default async function MyProjectsPage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const user = await requireAction("tasks.work");
  await connectDb();
  const [projects, unread] = await Promise.all([
    myProjectsFor(user),
    // New work given to this person on each project, shown as a count on its card until the project itself is opened (reading it in the bell does not clear it).
    newWorkByProject(user.username),
  ]);
  // Special clients the Super Admin sent to the Other team (or to the team lead): shown here as cards, because they are not projects yet.
  const sentWhere = (user.role === "employee" && (await otherUsernames()).has(user.username) ? ["other", `fl:${user.username}`] : []).concat(user.lead ? ["lead"] : []);
  const sent = sentWhere.length ? await SpecialClient.find({ sentTo: { $in: sentWhere } }).select("code name type sentAt clientCode").sort({ sentAt: -1 }).limit(50).lean() : [];
  // The people the Super Admin picked on the dashboard also see their tasks by type.
  const work = user.role === "employee" ? await workTypeSettings() : null;
  const unreadOf = (code: string) => unread.get(`/projects/${code}`) ?? 0;

  return (
    <>
      <AutoRefresh />
      <PageHeader title="My projects" subtitle="Projects you are working on. Open one to add tasks and move them along." />
      {projects.length === 0 && sent.length === 0 ? (
        <EmptyState title="No projects yet" text="Work given to you shows up here." />
      ) : (
        <div className="mb-8 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {sent.filter((c) => !c.clientCode || !projects.some((p) => p.clientCode === c.clientCode)).map((c) => (
            <DialogButton
              key={c.code}
              label={`${c.name} details`}
              title={c.name}
              subtitle={`${c.code} · ${c.type}`}
              triggerClass="block w-full rounded-2xl border border-brand-300 bg-white p-5 text-left shadow-[0_8px_24px_rgba(76,29,149,0.14),0_2px_6px_rgba(28,33,66,0.10)] hover:border-brand-500"
              trigger={
                <>
                  <span className="block font-semibold text-ink">{c.name}</span>
                  <span className="block text-sm font-normal text-muted">{c.code} · {c.type}</span>
                  <span className="mt-2 block text-xs font-normal text-muted">Sent to your team by the Super Admin. You will be added to its project team when the project starts.</span>
                </>
              }
            >
              <dl className="grid gap-3 text-sm">
                <div><dt className="text-xs text-muted">Client</dt><dd className="font-semibold">{c.name}</dd></div>
                <div><dt className="text-xs text-muted">Client ID</dt><dd>{c.code}</dd></div>
                <div><dt className="text-xs text-muted">Type</dt><dd>{c.type}</dd></div>
                {c.sentAt && <div><dt className="text-xs text-muted">Sent to your team</dt><dd>{formatDateTime(c.sentAt)}</dd></div>}
                <p className="rounded-xl bg-brand-50 p-3 text-xs text-muted">The project is not started yet. When it starts, you will be added to its project team and it will open from this page.</p>
              </dl>
            </DialogButton>
          ))}
          {projects.map((p) => (
            <Link prefetch={false} key={p.code} href={`/projects/${p.code}?work=1`} className="relative rounded-2xl border border-brand-300 bg-white p-5 shadow-[0_8px_24px_rgba(76,29,149,0.14),0_2px_6px_rgba(28,33,66,0.10)] hover:border-brand-500">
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
      {user.role === "marketing" && <MyTaskTypes username={user.username} day={(await searchParams).day} />}
      {work?.people.includes(user.username) && <MyTaskTypes username={user.username} day={(await searchParams).day} types={work.types} />}
    </>
  );
}
