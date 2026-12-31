import { Field } from "@/components/ui/field";
import { ActionForm } from "@/components/ui/form";
import { saveHeadRateAction, saveSalesSettingsAction, saveStaffTargetAction, saveTargetDatesAction } from "@/server/sales-target-actions";

const grid = "grid gap-4 sm:grid-cols-2";

export function StaffTargetForm({ values }: { values: { username: string; name: string; target: string; rate: string; dailyLeads: string; dailyCalls: string } }) {
  return (
    <ActionForm action={saveStaffTargetAction} submit="Save" toastOnSuccess={false} className={grid}>
      <input type="hidden" name="username" value={values.username} />
      <div className="sm:col-span-2"><Field label="Display name" required name="name" defaultValue={values.name} maxLength={80} /></div>
      <Field label="Monthly target (LKR)" required name="target" type="number" min="0" defaultValue={values.target} />
      <Field label="Commission rate (%)" required name="rate" type="number" min="0" max="100" step="0.1" defaultValue={values.rate} />
      <Field label="Daily new leads" required name="dailyLeads" type="number" min="0" step="1" defaultValue={values.dailyLeads} />
      <Field label="Daily answered calls" required name="dailyCalls" type="number" min="0" step="1" defaultValue={values.dailyCalls} />
    </ActionForm>
  );
}

/** The Super Admin sets what part of the team's approved sales the Sales Head earns. */
export function HeadRateForm({ username, rate }: { username: string; rate: number }) {
  return (
    <ActionForm action={saveHeadRateAction} submit="Save percentage">
      <input type="hidden" name="username" value={username} />
      <Field label="Percentage of the team's approved sales (%)" required name="rate" type="number" min="0" max="100" step="0.1" defaultValue={String(rate)} />
      <p className="text-xs text-muted">Counted on every payment you approve for the sales team. The commission is worked out for you and filled in when you add the salary payment.</p>
    </ActionForm>
  );
}

export function TargetDatesForm({ start, deadline }: { start: string; deadline: string }) {
  return (
    <ActionForm action={saveTargetDatesAction} submit="Save dates" className={grid}>
      <Field label="Start date" required name="start" type="date" defaultValue={start} />
      <Field label="Deadline" name="deadline" type="date" defaultValue={deadline} />
      <p className="text-xs text-muted sm:col-span-2">Money collected from the start date to the deadline counts towards the target. Leave the deadline empty to have a target for each month.</p>
    </ActionForm>
  );
}

export function SalesSettingsForm({ values }: { values: { monthlyTarget: string; monthlyConversions: string; dailyLeads: string; dailyCalls: string; defaultRate: string } }) {
  return (
    <ActionForm action={saveSalesSettingsAction} submit="Save settings" className={grid}>
      <Field label="Company sales target (LKR)" required name="monthlyTarget" type="number" min="0" defaultValue={values.monthlyTarget} />
      <Field label="Monthly conversions target (clients)" required name="monthlyConversions" type="number" min="0" step="1" defaultValue={values.monthlyConversions} />
      <Field label="Default commission rate (%)" required name="defaultRate" type="number" min="0" max="100" step="0.1" defaultValue={values.defaultRate} />
      <Field label="Daily new leads target" required name="dailyLeads" type="number" min="0" step="1" defaultValue={values.dailyLeads} />
      <Field label="Daily answered calls target" required name="dailyCalls" type="number" min="0" step="1" defaultValue={values.dailyCalls} />
    </ActionForm>
  );
}
