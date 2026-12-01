import { Field } from "@/components/ui/field";
import { ActionForm } from "@/components/ui/form";
import { RichText } from "@/components/ui/rich-text";
import { saveCompanyMilestoneAction, saveCompanyTaskAction } from "@/server/company-task-actions";

type Milestone = { id: string; title: string; description: string; dueDate: string; people: number };
type Task = { id: string; title: string; description: string; dueDate: string };

/** Add or edit a company milestone. Nobody is assigned: its tasks are taken by whoever is free. */
export function CompanyMilestoneForm({ milestone }: { milestone?: Milestone }) {
  return (
    <ActionForm action={saveCompanyMilestoneAction} submit={milestone ? "Save milestone" : "Add milestone"} resetOnSuccess={!milestone} className="grid gap-4 sm:grid-cols-2">
      <input type="hidden" name="id" value={milestone?.id ?? ""} />
      <div className="sm:col-span-2"><Field label="Title" required name="title" defaultValue={milestone?.title ?? ""} maxLength={120} /></div>
      <div className="sm:col-span-2"><RichText label="Short description" name="description" defaultValue={milestone?.description ?? ""} placeholder="What this is about, with any links or notes." /></div>
      <Field label="Due date" name="dueDate" type="date" defaultValue={milestone?.dueDate ?? ""} />
      <Field label="How many people it needs" required name="people" type="number" min="1" max="50" step="1" defaultValue={milestone?.people ?? 1} />
    </ActionForm>
  );
}

/** Add or edit a task inside a company milestone. A task with no due date is due when its milestone is. */
export function CompanyTaskForm({ milestoneId, task }: { milestoneId: string; task?: Task }) {
  return (
    <ActionForm action={saveCompanyTaskAction} submit={task ? "Save task" : "Add task"} resetOnSuccess={!task} className="grid gap-4 sm:grid-cols-2">
      <input type="hidden" name="id" value={task?.id ?? ""} />
      <input type="hidden" name="milestoneId" value={milestoneId} />
      <div className="sm:col-span-2"><Field label="Title" required name="title" defaultValue={task?.title ?? ""} maxLength={120} /></div>
      <div className="sm:col-span-2"><RichText label="Short description" name="description" defaultValue={task?.description ?? ""} placeholder="What this person should do." /></div>
      <Field label="Due date" name="dueDate" type="date" defaultValue={task?.dueDate ?? ""} />
    </ActionForm>
  );
}
