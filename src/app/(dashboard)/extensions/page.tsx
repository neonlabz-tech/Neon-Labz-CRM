import { redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { ConfirmButton } from "@/components/ui/confirm";
import { EmptyState, PageHeader } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { requireUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { formatDateTime } from "@/lib/utils";
import { decideExtensionAction } from "@/server/extension-actions";
import { Extension } from "@/models/extension";
import { Milestone } from "@/models/milestone";
import { Project } from "@/models/project";
import { Task } from "@/models/task";

export const metadata = { title: "Extension requests" };

export default async function ExtensionsPage() {
  const user = await requireUser();
  if (user.role !== "superadmin") redirect("/dashboard");
  await connectDb();
  const rows = await Extension.find().sort({ status: -1, createdAt: -1 }).limit(100).lean();
  // What else the approval would move: the milestone (always follows its tasks) and a warning when the project ends earlier.
  const tasks = await Task.find({ _id: { $in: rows.map((r) => r.taskId) } }).select("milestoneId projectId").lean();
  const [milestones, projects] = await Promise.all([
    Milestone.find({ _id: { $in: tasks.map((t) => t.milestoneId) } }).select("dueDate").lean(),
    Project.find({ _id: { $in: tasks.map((t) => t.projectId) } }).select("dueDate").lean(),
  ]);
  const notes = new Map(rows.map((r) => {
    const task = tasks.find((t) => String(t._id) === String(r.taskId));
    const milestone = milestones.find((m) => String(m._id) === String(task?.milestoneId));
    const project = projects.find((p) => String(p._id) === String(task?.projectId));
    const lines: string[] = [];
    if (r.status === "pending" && milestone?.dueDate && r.newDue > milestone.dueDate) lines.push(`Milestone due ${milestone.dueDate} → ${r.newDue}`);
    if (r.status === "pending" && project?.dueDate && r.newDue > project.dueDate) lines.push(`Project due is ${project.dueDate} (earlier)`);
    return [String(r._id), lines];
  }));
  const tone = { pending: "warning", approved: "success", rejected: "danger" } as const;
  return (
    <>
      <PageHeader title="Extension requests" subtitle="Due dates that are less than 2 days away can only be moved by you." />
      {rows.length === 0 ? <EmptyState title="No requests" text="When someone asks to move a due date, it shows here." /> : (
        <DataTable
          rows={rows}
          rowKey={(r) => String(r._id)}
          columns={[
            { header: "Task", cell: (r) => <span><strong>{r.taskTitle}</strong><span className="block text-xs text-muted">{r.projectCode} · {formatDateTime(r.createdAt)}</span></span> },
            { header: "Asked by", cell: (r) => r.requestedBy },
            { header: "Due date", cell: (r) => <span>{r.currentDue || "–"} → {r.newDue}{(notes.get(String(r._id)) ?? []).map((line) => <span key={line} className="block text-xs text-warning">{line}</span>)}</span> },
            { header: "Reason", cell: (r) => r.reason },
            { header: "Status", cell: (r) => <Badge tone={tone[r.status as keyof typeof tone]}>{r.status}</Badge> },
            {
              header: "Actions",
              cell: (r) => r.status !== "pending" ? <span className="text-xs text-muted">{r.decidedBy}</span> : (
                <span className="flex gap-2">
                  <ConfirmButton label="Approve" variant="primary" title="Approve this extension?" text={`The due date will move to ${r.newDue}.`} confirmLabel="Approve" run={decideExtensionAction.bind(null, String(r._id), true)} />
                  <ConfirmButton label="Reject" title="Reject this extension?" text="The due date stays as it is." confirmLabel="Reject" run={decideExtensionAction.bind(null, String(r._id), false)} />
                </span>
              ),
            },
          ]}
        />
      )}
    </>
  );
}
