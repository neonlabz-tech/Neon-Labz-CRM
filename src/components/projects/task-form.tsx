import { Field, SelectField, TextareaField } from "@/components/ui/field";
import { DialogButton } from "@/components/ui/dialog-button";
import { RichText } from "@/components/ui/rich-text";
import { ActionForm } from "@/components/ui/form";
import { addDays, todayISO } from "@/lib/dates";
import { TASK_TYPES } from "@/lib/task-type";
import { PRIORITY, taskStatusKeys, TASK_STATUS } from "@/lib/projects";
import { requestExtensionAction } from "@/server/extension-actions";
import { saveTaskAction } from "@/server/task-actions";

export type TaskView = {
  id: string; code: string; title: string; priority: string; assigneeCode: string; startDate: string; dueDate: string;
  description: string; status: string; estimatedHours: number; taskType?: string;
};
type Props = { projectCode: string; milestoneId: string; task?: TaskView; employees: { username: string; label: string }[]; manager: boolean; department?: string; superAdmin?: boolean; minDate?: string; maxDate?: string };

export function TaskForm({ projectCode, milestoneId, task, employees, manager, department = "software", superAdmin = false, minDate, maxDate }: Props) {
  // Less than 2 days before the due date (or after it), only the Super Admin can change the due date.
  const dueLocked = Boolean(task?.dueDate) && !superAdmin && todayISO() > addDays(task?.dueDate ?? "", -2);
  const allowed = taskStatusKeys(department);
  const statuses = Object.entries(TASK_STATUS).filter(([key]) => allowed.includes(key as keyof typeof TASK_STATUS) && (manager || (key !== "done" && key !== "waiting")));
  return (
    <>
    <ActionForm action={saveTaskAction} submit={task ? "Save task" : "Add task"} resetOnSuccess={!task} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="projectCode" value={projectCode} />
      <input type="hidden" name="milestoneId" value={milestoneId} />
      {task && <input type="hidden" name="id" value={task.id} />}
      <div className="sm:col-span-2"><Field label="Task" name="title" defaultValue={task?.title} required /></div>
      <SelectField label="Priority" name="priority" defaultValue={task?.priority ?? "medium"}>
        {Object.entries(PRIORITY).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </SelectField>
      <SelectField label="Status" name="status" defaultValue={task?.status ?? "not-started"}>
        {statuses.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </SelectField>
      {department === "marketing" && (
        <SelectField label="Task type" name="taskType" defaultValue={task?.taskType ?? ""}>
          <option value="">Pick from the title</option>
          {TASK_TYPES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </SelectField>
      )}
      {manager && (
        <SelectField label="Assigned to" name="assigneeCode" defaultValue={task?.assigneeCode ?? ""}>
          <option value="">Nobody yet</option>
          {employees.map((e) => <option key={e.username} value={e.username}>{e.label}</option>)}
        </SelectField>
      )}
      <Field label="Start" name="startDate" type="date" defaultValue={task?.startDate} min={minDate || undefined} max={maxDate || undefined} />
      <Field label="Due" name="dueDate" type="date" defaultValue={task?.dueDate} min={minDate || undefined} max={superAdmin ? undefined : maxDate || undefined} readOnly={dueLocked} />
      {superAdmin && <div className="sm:col-span-2"><Field label="Finished on (only for work done earlier)" name="finishedOn" type="date" max={todayISO()} /><p className="mt-1 text-xs text-muted">Needs the status Done. Leave empty to use today.</p></div>}
      {dueLocked && <p className="text-xs text-warning sm:col-span-2">The due date can only be changed up to 2 days before it. Ask the Super Admin to change it.</p>}
      <div className="grid grid-cols-2 gap-3 sm:col-span-2">
        <Field label="Estimated hours" name="estimatedHours" type="number" step="1" min="0" max="200" required defaultValue={task ? String(Math.floor(Math.round((task.estimatedHours || 0) * 60) / 60)) : ""} placeholder="e.g. 2" />
        <Field label="Minutes" name="estimatedMinutes" type="number" step="5" min="0" max="59" defaultValue={task ? String(Math.round((task.estimatedHours || 0) * 60) % 60) : "0"} placeholder="e.g. 30" />
      </div>
      {(minDate || maxDate) && <p className="text-xs text-muted sm:col-span-2">Task dates must be within the milestone: {minDate || "…"} → {maxDate || "…"}.{superAdmin ? " A later due date moves the milestone too." : ""}</p>}
      <div className="sm:col-span-2"><RichText label="Details" name="description" defaultValue={task?.description} placeholder="Add the task breakdown, links or notes." /></div>
    </ActionForm>
    {dueLocked && task && (
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-3">
        <p className="text-sm font-semibold">Need more time? Ask the Super Admin.</p>
        <DialogButton large label="Request extension" title="Request extension" subtitle={`${task.code} · ${task.title}`} text="Request extension">
        <ActionForm action={requestExtensionAction} submit="Send request" resetOnSuccess className="grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="projectCode" value={projectCode} />
          <input type="hidden" name="taskId" value={task.id} />
          <Field label="New due date" name="newDue" type="date" min={task.dueDate} required />
          <div className="sm:col-span-2"><TextareaField label="Reason" name="reason" rows={2} required /></div>
        </ActionForm>
        </DialogButton>
      </div>
    )}
    </>
  );
}
