import { Field } from "@/components/ui/field";
import { ActionForm } from "@/components/ui/form";
import { RichText } from "@/components/ui/rich-text";
import { saveCompanyTaskAction } from "@/server/company-task-actions";

type Task = { id: string; title: string; description: string; dueDate: string; members: number };

/** Add or edit a company task. Nobody is assigned: the number of people says how many may take it. */
export function CompanyTaskForm({ task }: { task?: Task }) {
  return (
    <ActionForm action={saveCompanyTaskAction} submit={task ? "Save task" : "Add task"} resetOnSuccess={!task} className="grid gap-4 sm:grid-cols-2">
      <input type="hidden" name="id" value={task?.id ?? ""} />
      <div className="sm:col-span-2"><Field label="Title" required name="title" defaultValue={task?.title ?? ""} maxLength={120} /></div>
      <div className="sm:col-span-2"><RichText label="Short description" name="description" defaultValue={task?.description ?? ""} placeholder="What needs doing, with any links, tables or notes." /></div>
      <Field label="Due date" name="dueDate" type="date" defaultValue={task?.dueDate ?? ""} />
      <Field label="How many people can take it (optional)" name="members" type="number" min="1" max="50" step="1" placeholder="Empty = anyone" defaultValue={task?.members ? task.members : ""} />
    </ActionForm>
  );
}
