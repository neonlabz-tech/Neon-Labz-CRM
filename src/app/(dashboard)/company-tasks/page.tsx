import { Pencil, Trash2 } from "lucide-react";
import { CompanyMilestoneForm, CompanyTaskForm } from "@/components/company/company-task-form";
import { Badge } from "@/components/ui/badge";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { ConfirmButton } from "@/components/ui/confirm";
import { DialogButton } from "@/components/ui/dialog-button";
import { requireAction } from "@/lib/auth";
import { canReviewTask } from "@/lib/company-review";
import { connectDb } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { can, type Role } from "@/lib/permissions";
import { marketingUsernames } from "@/lib/project-access";
import { richToHtml } from "@/lib/rich-text";
import { formatDay } from "@/lib/utils";
import { deleteCompanyMilestoneAction, deleteCompanyTaskAction, moveCompanyTaskAction, releaseCompanyTaskAction, reviewCompanyTaskAction, takeBackCompanyTaskAction, takeCompanyTaskAction } from "@/server/company-task-actions";
import { CompanyMilestone } from "@/models/company-milestone";
import { CompanyTask } from "@/models/company-task";
import { User } from "@/models/user";

export const metadata = { title: "Company milestones" };

/** The board's columns. "Taken" is for tasks someone else has: other people see that it is taken, not how far along it is. */
const COLUMNS = [{ key: "open", title: "Open" }, { key: "todo", title: "To Do" }, { key: "in-progress", title: "In Progress" }, { key: "completed", title: "Ready for review" }, { key: "done", title: "Done" }, { key: "taken", title: "Taken" }];

type Task = { id: string; title: string; description: string; dueDate: string; assignee: string; status: string };

const Rich = ({ html }: { html: string }) => (html ? <div className="rich mt-1 max-w-md text-xs text-muted" dangerouslySetInnerHTML={{ __html: richToHtml(html) }} /> : null);

/**
 * Company milestones belong to nobody. The Super Admin adds a milestone and the tasks that split it between people; anyone takes a task and
 * works it like any other. Names stay hidden from other employees. The person's own manager (or the Super Admin) marks it Done.
 */
export default async function CompanyMilestonesPage() {
  const user = await requireAction("company.view");
  const admin = user.role === "superadmin";
  const today = todayISO();
  await connectDb();
  const milestones = await CompanyMilestone.find().sort({ createdAt: -1 }).limit(100).lean();
  const found = milestones.length ? await CompanyTask.find({ milestoneId: { $in: milestones.map((m) => m._id) } }).sort({ createdAt: 1 }).lean() : [];
  const tasks = found.map((t) => ({ milestoneId: String(t.milestoneId), task: { id: String(t._id), title: t.title, description: t.description ?? "", dueDate: t.dueDate ?? "", assignee: t.assignee ?? "", status: t.status } as Task }));

  // To know who reviews a task, the Super Admin, Project Manager and Marketing head need the role and team of whoever took it.
  const reviewer = user.role === "superadmin" || user.role === "pm" || user.role === "marketing";
  const names = [...new Set(tasks.map((t) => t.task.assignee).filter(Boolean))];
  const people = reviewer && names.length ? await User.find({ username: { $in: names } }).select("username role").lean() : [];
  const marketing = reviewer && names.length ? await marketingUsernames() : new Set<string>();
  const roleOf = new Map(people.map((p) => [p.username, p.role as Role]));
  const reviews = (assignee: string) => reviewer && Boolean(assignee) && canReviewTask(user.role, { role: roleOf.get(assignee) ?? "employee", marketing: marketing.has(assignee) });
  const mayTake = can(user.role, "company.take");
  const seesStatus = (t: Task) => admin || t.assignee === user.username || reviews(t.assignee);
  const columnOf = (t: Task) => (!t.assignee ? "open" : seesStatus(t) ? (t.status === "not-started" ? "todo" : t.status) : "taken");

  const actions = (t: Task) => {
    const mine = t.assignee === user.username;
    const parts: React.ReactNode[] = [];
    if (!t.assignee && mayTake) {
      parts.push(<ConfirmButton key="take" variant="primary" label="Take" title="Take this task?" text="It becomes yours and appears in My work. When it is done your manager marks it Done and you earn 1 extra point." confirmLabel="Take it" run={takeCompanyTaskAction.bind(null, t.id)} />);
    }
    if (mine && t.status === "not-started") {
      parts.push(<ConfirmButton key="start" variant="outline" label="Start" title="Start this task?" text="It moves to In Progress." confirmLabel="Start" run={moveCompanyTaskAction.bind(null, t.id, "in-progress")} />);
      parts.push(<ConfirmButton key="release" variant="outline" label="Untake" title="Untake this task?" text="It goes back to Open and someone else can take it. You can only do this before you start." confirmLabel="Untake" run={releaseCompanyTaskAction.bind(null, t.id)} />);
    }
    if (mine && t.status === "in-progress") {
      parts.push(<ConfirmButton key="review" variant="primary" label="Ready for review" title="Send for review?" text="Your manager checks it and marks it Done." confirmLabel="Send" run={moveCompanyTaskAction.bind(null, t.id, "completed")} />);
    }
    if (mine && t.status === "completed") parts.push(<span key="wait" className="text-xs text-muted">Waiting for review</span>);
    if (mine && t.status === "done") parts.push(<span key="pt" className="text-xs font-semibold text-success">1 point earned</span>);
    if (reviews(t.assignee) && t.status === "completed") {
      parts.push(<ConfirmButton key="done" variant="primary" label="Done" title="Mark this task Done?" text={`${t.assignee} earns 1 extra point.`} confirmLabel="Mark Done" run={reviewCompanyTaskAction.bind(null, t.id, "done")} />);
      parts.push(<ConfirmButton key="back" variant="outline" label="Send back" title="Send this task back?" text="It returns to In Progress." confirmLabel="Send back" run={reviewCompanyTaskAction.bind(null, t.id, "in-progress")} />);
    }
    if (t.assignee && t.status !== "done" && !(mine && t.status === "not-started") && (admin || reviews(t.assignee))) {
      parts.push(<ConfirmButton key="takeback" variant="outline" label="Take back" title="Take this task back?" text={`${t.assignee} loses it and it becomes Open for someone else to take. Their progress is not counted.`} confirmLabel="Take back" run={takeBackCompanyTaskAction.bind(null, t.id)} />);
    }
    return parts;
  };

  return (
    <>
      <PageHeader title="Company milestones" subtitle="Work for the whole company. Take a task, do it like any other task, and your manager marks it Done. Each Done task earns 1 extra point.">
        {admin && (
          <DialogButton label="Add company milestone" title="Add company milestone" subtitle="Nobody is assigned. Add its tasks next; people take them." text="Add company milestone" large variant="primary">
            <CompanyMilestoneForm />
          </DialogButton>
        )}
      </PageHeader>
      {milestones.length === 0 ? <EmptyState title="No company milestones yet" text={admin ? "Add a milestone, then the tasks that split it between people." : "When the company adds work anyone can take, it shows up here."} /> : milestones.map((m) => {
        const id = String(m._id);
        const list = tasks.filter((t) => t.milestoneId === id).map((t) => t.task);
        const taken = list.filter((t) => t.assignee).length;
        const finished = list.length > 0 && list.every((t) => t.status === "done");
        const state = finished ? "Done" : taken > 0 ? "In progress" : "Open";
        return (
          <Card key={id} className="mb-6">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold">{m.title}</h2>
                <p className="mt-0.5 text-xs text-muted">{m.dueDate ? `Due ${formatDay(m.dueDate)} · ` : ""}Needs {m.people} {m.people === 1 ? "person" : "people"} · {taken} of {list.length} tasks taken</p>
                <Rich html={m.description ?? ""} />
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={finished ? "success" : taken > 0 ? "brand" : "warning"}>{state}</Badge>
                {admin && (
                  <>
                    <DialogButton label="Add task" title="Add task" subtitle={m.title} text="Add task" variant="primary"><CompanyTaskForm milestoneId={id} /></DialogButton>
                    <DialogButton label="Edit milestone" title="Edit company milestone" subtitle={m.title} icon={<Pencil className="h-4 w-4" />}>
                      <CompanyMilestoneForm milestone={{ id, title: m.title, description: richToHtml(m.description ?? ""), dueDate: m.dueDate ?? "", people: m.people }} />
                    </DialogButton>
                    <ConfirmButton icon={<Trash2 className="h-4 w-4" />} label="Delete" title="Delete this milestone?" text={`“${m.title}” and all ${list.length} of its tasks are removed for everyone. This cannot be undone.`} confirmLabel="Delete" run={deleteCompanyMilestoneAction.bind(null, id)} />
                  </>
                )}
              </div>
            </div>
            {list.length === 0 ? <p className="text-sm text-muted">{admin ? "No tasks yet. Add one for each person who works on this." : "No tasks yet."}</p> : (
              <div className={`grid gap-3 md:grid-cols-2 ${list.some((t) => columnOf(t) === "taken") ? "xl:grid-cols-6" : "xl:grid-cols-5"}`}>
                {COLUMNS.map((col) => {
                  const cards = list.filter((t) => columnOf(t) === col.key);
                  if (col.key === "taken" && cards.length === 0) return null;
                  return (
                    <div key={col.key} className="rounded-xl bg-canvas p-2.5 text-ink">
                      <p className="mb-2 flex justify-between px-1 text-xs font-semibold uppercase tracking-wide text-muted"><span>{col.title}</span><span>{cards.length}</span></p>
                      <div className="min-h-12 space-y-2">
                        {cards.map((t) => {
                          const extra = actions(t);
                          return (
                            <article key={t.id} className="rounded-xl border border-line bg-white p-3 text-sm shadow-sm">
                              <p className="font-semibold">{t.title}</p>
                              <Rich html={t.description} />
                              <p className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                                {t.dueDate ? <span>Due {formatDay(t.dueDate)}</span> : null}
                                {t.dueDate && t.dueDate < today && t.assignee && (t.status === "not-started" || t.status === "in-progress") && <Badge tone="danger">Overdue</Badge>}
                                {t.assignee && (t.assignee === user.username ? <span>· You</span> : admin || reviews(t.assignee) ? <span>· {t.assignee}</span> : null)}
                              </p>
                              {(extra.length > 0 || admin) && (
                                <div className="mt-3 flex flex-wrap items-center gap-2">
                                  {extra}
                                  {admin && (
                                    <>
                                      <DialogButton label="Edit task" title="Edit task" subtitle={t.title} icon={<Pencil className="h-4 w-4" />}>
                                        <CompanyTaskForm milestoneId={id} task={{ id: t.id, title: t.title, description: richToHtml(t.description), dueDate: t.dueDate }} />
                                      </DialogButton>
                                      <ConfirmButton icon={<Trash2 className="h-4 w-4" />} label="Delete" title="Delete this task?" text={`“${t.title}” is removed${t.assignee ? `, and ${t.assignee} loses it` : ""}. This cannot be undone.`} confirmLabel="Delete" run={deleteCompanyTaskAction.bind(null, t.id)} />
                                    </>
                                  )}
                                </div>
                              )}
                            </article>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        );
      })}
    </>
  );
}
