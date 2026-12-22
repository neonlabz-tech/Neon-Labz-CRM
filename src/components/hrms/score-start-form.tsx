import { Field, SelectField } from "@/components/ui/field";
import { RemoveStartButton } from "./remove-start-button";
import { ActionForm } from "@/components/ui/form";
import { savePersonalStartAction, saveScoreStartAction } from "@/server/score-actions";

/** Super Admin: the day and time scores start counting from. */
export function ScoreStartForm({ value, time }: { value: string; time: string }) {
  return (
    <ActionForm action={saveScoreStartAction} submit="Save" className="flex flex-wrap items-end gap-3">
      <Field label="Date" name="startDate" type="date" defaultValue={value} className="w-44" />
      <Field label="Time" name="startTime" type="time" defaultValue={time} className="w-36" />
    </ActionForm>
  );
}

/** Super Admin: pick people whose own score starts again from a day and time of their own. */
export function PersonalStartForm({ people, starts }: { people: { username: string; name: string }[]; starts: Record<string, { date: string; time: string }> }) {
  const nameOf = new Map(people.map((p) => [p.username, p.name]));
  return (
    <div className="space-y-3">
      <ActionForm action={savePersonalStartAction} submit="Save" resetOnSuccess className="flex flex-wrap items-end gap-3">
        <SelectField label="Person" name="username" defaultValue="" className="w-44">
          <option value="">Choose</option>
          {people.map((p) => <option key={p.username} value={p.username}>{p.name}</option>)}
        </SelectField>
        <Field label="From" name="date" type="date" className="w-44" />
        <Field label="Time" name="time" type="time" defaultValue="00:00" className="w-36" />
      </ActionForm>
      {Object.keys(starts).length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {Object.entries(starts).map(([username, v]) => (
            <li key={username} className="flex items-center gap-2 rounded-full bg-white py-1 pl-3 pr-1 text-xs text-ink">
              <span><b>{nameOf.get(username) ?? username}</b> · {v.date} {v.time}</span>
              <RemoveStartButton username={username} name={nameOf.get(username) ?? username} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
