import { Field } from "@/components/ui/field";
import { ActionForm } from "@/components/ui/form";
import { saveScoreStartAction } from "@/server/score-actions";

/** Super Admin: the day and time scores start counting from. */
export function ScoreStartForm({ value, time }: { value: string; time: string }) {
  return (
    <ActionForm action={saveScoreStartAction} submit="Save" className="flex flex-wrap items-end gap-3">
      <Field label="Scores count from" name="startDate" type="date" defaultValue={value} />
      <Field label="Time" name="startTime" type="time" defaultValue={time} />
    </ActionForm>
  );
}
