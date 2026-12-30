import { SelectField } from "@/components/ui/field";
import { ActionForm } from "@/components/ui/form";
import { saveAwardAction } from "@/server/race-actions";

export function AwardForm({ month, username, people }: { month: string; username: string; people: { username: string; name: string }[] }) {
  return (
    <ActionForm action={saveAwardAction} submit="Save" className="grid gap-3">
      <input type="hidden" name="month" value={month} />
      <SelectField label="Employee of the Month" name="username" defaultValue={username}>
        <option value="">Nobody</option>
        {people.map((p) => <option key={p.username} value={p.username}>{p.name} · {p.username}</option>)}
      </SelectField>
      <p className="text-xs text-muted">Everyone sees this name.</p>
    </ActionForm>
  );
}
