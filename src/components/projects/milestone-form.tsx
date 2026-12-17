import { Field, SelectField } from "@/components/ui/field";
import { AUDIENCES } from "@/lib/audience";
import { ActionForm } from "@/components/ui/form";
import { addDays, todayISO } from "@/lib/dates";
import { saveMilestoneAction } from "@/server/project-actions";

type MilestoneView = { id: string; title: string; startDate: string; dueDate: string; department: "software" | "marketing"; assignees: string[] };
type Props = {
  projectCode: string; type: "software" | "marketing" | "both"; allowed: ("software" | "marketing")[];
  employees: { username: string; label: string }[]; milestone?: MilestoneView;
  /** The Super Admin adding to a project with both parts chooses which team it goes to, or both. */
  admin?: boolean;
  /** The project's own dates: a milestone must stay inside them. */
  minDate?: string; maxDate?: string;
};

export function MilestoneForm({ projectCode, type, allowed, employees, milestone, admin = false, minDate, maxDate }: Props) {
  // Less than 2 days before the due date (or after it), only the Super Admin can change the milestone dates.
  const locked = Boolean(milestone?.dueDate) && !admin && todayISO() > addDays(milestone?.dueDate ?? "", -2);
  return (
    <ActionForm action={saveMilestoneAction} submit={milestone ? "Save milestone" : "Add milestone"} resetOnSuccess={!milestone} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="projectCode" value={projectCode} />
      {milestone && <input type="hidden" name="id" value={milestone.id} />}
      <div className="sm:col-span-2"><Field label="Milestone" name="title" defaultValue={milestone?.title} required /></div>
      <Field label="Start" name="startDate" type="date" defaultValue={milestone?.startDate} min={admin ? undefined : minDate || undefined} max={admin ? undefined : maxDate || undefined} readOnly={locked} />
      <Field label="Due" required name="dueDate" type="date" defaultValue={milestone?.dueDate} min={admin ? undefined : minDate || undefined} max={admin ? undefined : maxDate || undefined} readOnly={locked} />
      {locked && <p className="text-xs text-warning sm:col-span-2">The milestone dates can only be changed up to 2 days before the due date. Ask the Super Admin to change them.</p>}
      {(minDate || maxDate) && <p className="text-xs text-muted sm:col-span-2">Milestone dates must be within the project: {minDate || "…"} → {maxDate || "…"}.{admin ? " As Super Admin you can go outside them; the project dates then move too." : ""}</p>}
      {admin && !milestone && type === "both" ? (
        <>
          <SelectField label="Send to" required name="audience" defaultValue="both">
            {Object.entries(AUDIENCES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </SelectField>
          <input type="hidden" name="department" value="software" />
        </>
      ) : type === "both" ? (
        <SelectField label="Part of the project" required name="department" defaultValue={milestone?.department ?? allowed[0]}>
          {allowed.map((d) => <option key={d} value={d}>{d === "software" ? "Software" : "Marketing"}</option>)}
        </SelectField>
      ) : (
        <input type="hidden" name="department" value={allowed[0] ?? "software"} />
      )}
      <fieldset className="sm:col-span-2">
        <legend className="mb-1.5 text-sm font-medium">Employees on this milestone</legend>
        {employees.length === 0 ? <p className="text-sm text-muted">No employee logins yet.</p> : (
          <div className="grid gap-2 sm:grid-cols-2">
            {employees.map((e) => (
              <label key={e.username} className="flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm">
                <input type="checkbox" name="assignees" value={e.username} defaultChecked={milestone?.assignees.includes(e.username)} />{e.label}
              </label>
            ))}
          </div>
        )}
      </fieldset>
    </ActionForm>
  );
}
