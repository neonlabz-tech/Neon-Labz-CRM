import { Eye, Pencil, Trash2 } from "lucide-react";
import { ContributionRace } from "@/components/company/contribution-race";
import { CompanyTaskForm } from "@/components/company/company-task-form";
import { Badge } from "@/components/ui/badge";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { ConfirmButton } from "@/components/ui/confirm";
import { DataTable } from "@/components/ui/data-table";
import { DialogButton } from "@/components/ui/dialog-button";
import { requireAction } from "@/lib/auth";
import { canReviewTask } from "@/lib/company-review";
import { ensureCompanyMigrated } from "@/lib/company-migrate";
import { connectDb } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { can, type Role } from "@/lib/permissions";
import { marketingUsernames, otherUsernames } from "@/lib/project-access";
import { richHasText, richToHtml, richToLines } from "@/lib/rich-text";
import { formatDay } from "@/lib/utils";
import { deleteCompanyTaskAction, readyCompanyTaskAction, releaseCompanyTaskAction, reviewCompanyTaskAction, takeBackCompanyTaskAction, takeCompanyTaskAction } from "@/server/company-task-actions";
import { CompanyItem } from "@/models/company-item";
import { User } from "@/models/user";

export const metadata = { title: "Company milestones" };

/** The board's columns. Each person only sees their own work, plus the work of the people they review. */
const COLUMNS = [{ key: "open", title: "Open" }, { key: "taken", title: "Taken" }, { key: "completed", title: "Ready for review" }, { key: "done", title: "Done" }];
const DONE_SHOWN = 30;

type Share = { username: string; status: "taken" | "completed" | "done"; doneAt: Date | null };
type Item = { id: string; title: string; description: string; dueDate: string; members: number; group: string; takers: Share[] };

/** A short plain-text preview of the description, with an eye that opens all of it (tables and formatting included). */
function Description({ item }: { item: Item }) {
  if (!richHasText(item.description)) return null;
  const preview = richToLines(item.description).join(" · ");
  return (
    <div className="mt-1 flex items-start gap-1.5">
      <p className="line-clamp-2 min-w-0 flex-1 text-xs text-muted">{preview}</p>
      <DialogButton label="View full description" title={item.title} subtitle={item.dueDate ? `Due ${formatDay(item.dueDate)}` : undefined} icon={<Eye className="h-4 w-4" />}>
        <div className="rich text-sm" dangerouslySetInnerHTML={{ __html: richToHtml(item.description) }} />
      </DialogButton>
    </div>
  );
}

/**
 * Company tasks belong to nobody. The Super Admin adds a task and how many people it needs; each person takes a place on it, does it and sends it for review.
 * Their own manager (or the Super Admin) marks that person's share Done, and they earn 2 points. Names stay hidden from other employees.
 */
export default async function CompanyTasksPage() {
  const user = await requireAction("company.view");
  const admin = user.role === "superadmin";
  const today = todayISO();
  await ensureCompanyMigrated();
  await connectDb();
  const rows = await CompanyItem.find().sort({ createdAt: -1 }).limit(200).lean();
  const items: Item[] = rows.map((r) => ({
    id: String(r._id), title: r.title, description: r.description ?? "", dueDate: r.dueDate ?? "", members: r.members, group: r.group ?? "",
    takers: r.takers.map((t) => ({ username: t.username, status: t.status as Share["status"], doneAt: t.doneAt ?? null })),
  }));

  // To know who reviews a share, the Super Admin, Project Manager and Marketing head need the role and team of whoever took it.
  const reviewer = user.role === "superadmin" || user.role === "pm" || user.role === "marketing";
  const names = [...new Set(items.flatMap((i) => i.takers.map((t) => t.username)))];
  const people = reviewer && names.length ? await User.find({ username: { $in: names } }).select("username role").lean() : [];
  const marketing = reviewer && names.length ? await marketingUsernames() : new Set<string>();
  const others = reviewer && names.length ? await otherUsernames() : new Set<string>();
  const roleOf = new Map(people.map((p) => [p.username, p.role as Role]));
  const reviews = (member: string) => reviewer && canReviewTask(user.role, { role: roleOf.get(member) ?? "employee", marketing: marketing.has(member), other: others.has(member) });
  const mayTake = can(user.role, "company.take");
  const sees = (member: string) => admin || member === user.username || reviews(member);

  // A task you already took lives in your own columns, so it is not offered again under Open.
  const open = items.filter((i) => (i.members === 0 || i.takers.length < i.members) && !i.takers.some((t) => t.username === user.username));
  const shares = items.flatMap((item) => item.takers.filter((share) => sees(share.username)).map((share) => ({ item, share, column: share.status })));
  // Every place is taken and none of them is yours to see: show it under Taken as "3 of 3 taken", without the names.
  const fullOthers = items.filter((i) => i.members > 0 && i.takers.length >= i.members && i.takers.some((t) => t.status !== "done") && !i.takers.some((t) => sees(t.username)));
  const doneShares = shares.filter((s) => s.column === "done").sort((a, b) => (b.share.doneAt?.getTime() ?? 0) - (a.share.doneAt?.getTime() ?? 0));
  const columnCards = (key: string) => (key === "done" ? doneShares.slice(0, DONE_SHOWN) : shares.filter((s) => s.column === key));

  const shareActions = (item: Item, share: Share) => {
    const mine = share.username === user.username;
    const parts: React.ReactNode[] = [];
    if (mine && share.status === "taken") {
      parts.push(<ConfirmButton key="review" variant="primary" label="Ready for review" title="Send for review?" text="Your manager checks it and marks it Done." confirmLabel="Send" run={readyCompanyTaskAction.bind(null, item.id)} />);
      parts.push(<ConfirmButton key="untake" variant="outline" label="Untake" title="Untake this task?" text="Your place opens up and someone else can take it. You can only do this before you send it for review." confirmLabel="Untake" run={releaseCompanyTaskAction.bind(null, item.id)} />);
    }
    if (mine && share.status === "completed") parts.push(<span key="wait" className="text-xs text-muted">Waiting for review</span>);
    if (mine && share.status === "done") parts.push(<span key="pt" className="text-xs font-semibold text-success">2 points earned</span>);
    if (reviews(share.username) && share.status === "completed") {
      parts.push(<ConfirmButton key="done" variant="primary" label="Done" title="Mark this Done?" text={`${share.username} earns 2 extra points.`} confirmLabel="Mark Done" run={reviewCompanyTaskAction.bind(null, item.id, share.username, "done")} />);
      parts.push(<ConfirmButton key="back" variant="outline" label="Send back" title="Send this back?" text={`${share.username} has to finish it again.`} confirmLabel="Send back" run={reviewCompanyTaskAction.bind(null, item.id, share.username, "back")} />);
    }
    if (share.status !== "done" && (admin || reviews(share.username)) && !mine) {
      parts.push(<ConfirmButton key="takeback" variant="outline" label="Take back" title="Take this back?" text={`${share.username} loses their place and it opens up for someone else. Their progress is not counted.`} confirmLabel="Take back" run={takeBackCompanyTaskAction.bind(null, item.id, share.username)} />);
    }
    return parts;
  };

  return (
    <>
      <PageHeader title="Company milestones">
        {admin && (
          <DialogButton label="Add company task" title="Add company task" subtitle="Nobody is assigned. Say how many people can take it." text="Add company task" large variant="primary">
            <CompanyTaskForm />
          </DialogButton>
        )}
      </PageHeader>
      <ol className="mb-5 grid gap-1 rounded-xl border border-red-300 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-900 shadow-sm">
  <li><span className="mr-2 font-bold">01.</span>Anyone can pick up any available tasks. Each person can take many tasks at a time.</li>
  <li><span className="mr-2 font-bold">02.</span>Once completed, you have to click <strong>&quot;Ready for Review&quot;</strong>.</li>
  <li><span className="mr-2 font-bold">03.</span>After review, once your task is marked as <strong>Done</strong>. You will earn <span className="whitespace-nowrap rounded-md bg-red-600 px-1.5 py-0.5 font-extrabold text-white">2 points</span>.</li>
  <li><span className="mr-2 font-bold">04.</span>Only the best-performing participant who meets all requirements will be marked as Done.</li>
</ol>
      <ContributionRace username={user.username} admin={admin} />
      {items.length === 0 ? <EmptyState title="No company tasks yet" text={admin ? "Add a task and how many people it needs. People take it from here." : "When the company adds work anyone can take, it shows up here."} /> : (
        <Card className="mb-6">
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {COLUMNS.map((col) => {
              const cards = col.key === "open" ? open : columnCards(col.key);
              const total = col.key === "open" ? open.length : col.key === "done" ? doneShares.length : col.key === "taken" ? cards.length + fullOthers.length : cards.length;
              return (
                <div key={col.key} className="rounded-xl bg-canvas p-2.5 text-ink">
                  <p className="mb-2 flex justify-between px-1 text-xs font-semibold uppercase tracking-wide text-muted"><span>{col.title}</span><span>{total}</span></p>
                  <div className="min-h-12 space-y-2">
                    {col.key === "open" && open.map((item) => {
                      const mine = item.takers.some((t) => t.username === user.username);
                      return (
                        <article key={item.id} className="rounded-xl border border-line bg-white p-3 text-sm shadow-sm">
                          <p className="font-semibold">{item.title}</p>
                          {item.group && <p className="text-[11px] text-muted">From “{item.group}”</p>}
                          <Description item={item} />
                          <p className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                            {item.dueDate ? <span>Due {formatDay(item.dueDate)}</span> : null}
                            <span>{item.dueDate ? "· " : ""}<strong className="font-bold text-danger">{item.members === 0 ? "Anyone can take" : item.takers.length > 0 ? `${item.members - item.takers.length} more can take` : `${item.members} ${item.members === 1 ? "person" : "people"} can take`}</strong> · {item.members === 0 ? `${item.takers.length} taken` : `${item.takers.length} of ${item.members} taken`}</span>
                          </p>
                          {mayTake && !mine && (
                            <div className="mt-3">
                              <ConfirmButton variant="primary" label="Take" title="Take this task?" text="It becomes yours and appears in My projects & tasks. When it is done your manager marks it Done and you earn 2 extra points." confirmLabel="Take it" run={takeCompanyTaskAction.bind(null, item.id)} />
                            </div>
                          )}
                        </article>
                      );
                    })}
                    {col.key === "taken" && fullOthers.map((item) => (
                      <article key={`full-${item.id}`} className="rounded-xl border border-line bg-white p-3 text-sm shadow-sm">
                        <p className="font-semibold">{item.title}</p>
                        <Description item={item} />
                        <p className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                          {item.dueDate ? <span>Due {formatDay(item.dueDate)} ·</span> : null}
                          <strong className="font-bold text-brand-700">{item.takers.length} of {item.members} taken</strong>
                        </p>
                      </article>
                    ))}
                    {col.key !== "open" && (cards as typeof shares).map(({ item, share }) => {
                      const extra = shareActions(item, share);
                      const late = share.status === "taken" && item.dueDate && item.dueDate < today;
                      return (
                        <article key={`${item.id}-${share.username}`} className="rounded-xl border border-line bg-white p-3 text-sm shadow-sm">
                          <p className="font-semibold">{item.title}</p>
                          <Description item={item} />
                          <p className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                            {item.dueDate ? <span>Due {formatDay(item.dueDate)}</span> : null}
                            {late && <Badge tone="danger">Overdue</Badge>}
                            {share.username === user.username ? <span>· You</span> : <span>· {share.username}</span>}
                          </p>
                          {extra.length > 0 && <div className="mt-3 flex flex-wrap items-center gap-2">{extra}</div>}
                        </article>
                      );
                    })}
                  </div>
                  {col.key === "done" && doneShares.length > DONE_SHOWN && <p className="mt-2 px-1 text-xs text-muted">Showing the latest {DONE_SHOWN} of {doneShares.length}.</p>}
                </div>
              );
            })}
          </div>
        </Card>
      )}
      {admin && items.length > 0 && (
        <>
          <h2 className="mb-3 text-lg font-bold">Manage tasks</h2>
          <DataTable
            rows={items}
            rowKey={(i) => i.id}
            columns={[
              { header: "Task", cell: (i) => i.title },
              { header: "Due", cell: (i) => (i.dueDate ? formatDay(i.dueDate) : "—") },
              { header: "People", cell: (i) => (i.members === 0 ? `${i.takers.length} taken (no limit)` : `${i.takers.length} of ${i.members} taken`) },
              { header: "Done", cell: (i) => i.takers.filter((t) => t.status === "done").length },
              {
                header: "Actions",
                cell: (i) => (
                  <div className="flex items-center gap-2">
                    <DialogButton label="Edit task" title="Edit company task" subtitle={i.title} icon={<Pencil className="h-4 w-4" />}>
                      <CompanyTaskForm task={{ id: i.id, title: i.title, description: richToHtml(i.description), dueDate: i.dueDate, members: i.members }} />
                    </DialogButton>
                    <ConfirmButton icon={<Trash2 className="h-4 w-4" />} label="Delete" title="Delete this task?" text={`“${i.title}” is removed for everyone${i.takers.length ? `, and ${i.takers.length} ${i.takers.length === 1 ? "person loses" : "people lose"} their place` : ""}. This cannot be undone.`} confirmLabel="Delete" run={deleteCompanyTaskAction.bind(null, i.id)} />
                  </div>
                ),
              },
            ]}
          />
        </>
      )}
    </>
  );
}
